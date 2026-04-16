/**
 * OpenClaw Gateway v3 WebSocket JSON-RPC client (server-side, Node).
 *
 * Mirrors the Remote Openclaw browser client:
 *   - http(s) → ws(s) normalization; strips `/chat` path
 *   - connect.challenge → Ed25519 signature → `connect` RPC
 *   - request/response dispatch by numeric id
 *   - seq-based event deduplication (FIFO cap 2000)
 *   - session-scoped subscribe cache (one `sessions.messages.subscribe`
 *     per sessionKey, reset on reconnect)
 *   - exponential-backoff auto-reconnect (max 10 attempts, 30 s cap)
 *   - token usage sniffed from payloads and forwarded as a synthetic
 *     "token.usage" event
 *   - lifecycle transitions reported to openclaw-connection-state.ts
 *
 * Connections are cached per URL+token+scopes so repeated API calls reuse
 * a single authenticated socket.
 */

import { WebSocket } from "ws"
import { getDeviceIdentity } from "./openclaw-device"
import { updateConnection } from "./openclaw-connection-state"
import { extractUsage } from "./openclaw-extract"
import type {
  GatewayChatMessage,
  GatewayCreateCronJobInput,
  GatewayCronJob,
  GatewayModelChoice,
  GatewaySessionSummary,
  GatewayToolEntry,
  GatewayToolsCatalog,
  GatewayUpdateCronJobInput,
} from "@/types/openclaw"

type EventHandler = (payload: Record<string, unknown>, eventName: string) => void

interface Pending {
  resolve: (result: unknown) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

export interface WsClientOptions {
  url: string
  token?: string
  role?: string
  scopes?: string[]
  clientMode?: string
  requestTimeoutMs?: number
  connectTimeoutMs?: number
}

export function normalizeWsUrl(input: string): string {
  let u = input.trim()
  if (u.startsWith("https://")) u = "wss://" + u.slice("https://".length)
  else if (u.startsWith("http://")) u = "ws://" + u.slice("http://".length)
  try {
    const parsed = new URL(u)
    if (parsed.pathname === "/chat" || parsed.pathname === "/chat/") parsed.pathname = "/"
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, "")
    }
    return parsed.toString().replace(/\/$/, "")
  } catch {
    return u
  }
}

function deriveOrigin(wsUrl: string): string | null {
  try {
    const u = new URL(wsUrl)
    const scheme = u.protocol === "wss:" ? "https:" : "http:"
    return `${scheme}//${u.host}`
  } catch {
    return null
  }
}

const MAX_RECONNECT_ATTEMPTS = 10
const SEEN_SEQS_CAP = 2000
const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000, 30000] as const

export class GatewayRequestError extends Error {
  readonly code: string
  readonly requestId?: string
  readonly meta?: Record<string, unknown>

  constructor(message: string, code: string | number, opts?: { requestId?: string; meta?: Record<string, unknown> }) {
    super(message)
    this.name = "GatewayRequestError"
    this.code = typeof code === "number" ? String(code) : code
    this.requestId = opts?.requestId
    this.meta = opts?.meta
  }

  get isMethodNotFound(): boolean {
    if (this.code === "-32601" || this.code === "METHOD_NOT_FOUND") return true
    const m = this.message.toLowerCase()
    return m.includes("unknown_method") || m.includes("method_not_found") || m.includes("unknown method") || m.includes("method not found")
  }
}

export class OpenClawWsClient {
  private ws: WebSocket | null = null
  private requestId = 0
  private pending = new Map<string, Pending>()
  private handlers = new Set<EventHandler>()
  private authenticated = false
  private readonly url: string
  private readonly token?: string
  private readonly role: string
  private readonly scopes: string[]
  private readonly clientMode: string
  private readonly requestTimeoutMs: number
  private readonly connectTimeoutMs: number
  private connectPromise: Promise<void> | null = null
  private subscribedSessions = new Set<string>()
  private seenSeqs = new Set<string>()

  // Reconnect state
  private intentionalClose = false
  private reconnectAttempts = 0
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null

  constructor(opts: WsClientOptions) {
    this.url = normalizeWsUrl(opts.url)
    this.token = opts.token
    this.role = opts.role ?? "operator"
    this.scopes = opts.scopes ?? ["operator.read", "operator.write"]
    this.clientMode = opts.clientMode ?? "ui"
    this.requestTimeoutMs = opts.requestTimeoutMs ?? 15_000
    this.connectTimeoutMs = opts.connectTimeoutMs ?? 8_000
  }

  onEvent(handler: EventHandler): () => void {
    this.handlers.add(handler)
    return () => this.handlers.delete(handler)
  }

  get isConnected() {
    return this.authenticated && this.ws?.readyState === WebSocket.OPEN
  }

  async ensureConnected(): Promise<void> {
    if (this.isConnected) return
    if (this.connectPromise) return this.connectPromise
    this.connectPromise = this.doConnect().finally(() => {
      this.connectPromise = null
    })
    return this.connectPromise
  }

  async ensureSubscribed(sessionKey: string): Promise<void> {
    if (this.subscribedSessions.has(sessionKey)) return
    await this.request("sessions.messages.subscribe", { key: sessionKey })
    this.subscribedSessions.add(sessionKey)
  }

  private dispatchEvent(eventName: string, payload: Record<string, unknown>) {
    const seq = payload?.seq
    if (typeof seq === "string") {
      if (this.seenSeqs.has(seq)) return
      this.seenSeqs.add(seq)
      if (this.seenSeqs.size > SEEN_SEQS_CAP) {
        const first = this.seenSeqs.values().next().value
        if (first !== undefined) this.seenSeqs.delete(first)
      }
    }

    for (const h of this.handlers) {
      try { h(payload, eventName) } catch { /* ignore handler errors */ }
    }

    // Synthetic token.usage emission: if any event carries a usage object,
    // forward a companion event so subscribers don't need to re-parse.
    const usage = extractUsage(payload)
    if (usage && eventName !== "token.usage") {
      for (const h of this.handlers) {
        try { h({ usage } as Record<string, unknown>, "token.usage") } catch { /* ignore */ }
      }
    }
  }

  private emitInternal(eventName: string, payload: Record<string, unknown>) {
    for (const h of this.handlers) {
      try { h(payload, eventName) } catch { /* ignore */ }
    }
  }

  private doConnect(): Promise<void> {
    updateConnection({ state: "connecting", error: null })
    return new Promise((resolve, reject) => {
      // Send an Origin header that matches the gateway host so it passes
      // `gateway.controlUi.allowedOrigins` (or the host-header fallback).
      // Node's `ws` package does not send Origin by default, which causes
      // Openclaw gateways to reject the upgrade with "origin not allowed".
      const origin = deriveOrigin(this.url)
      const ws = new WebSocket(this.url, {
        headers: origin ? { Origin: origin } : undefined,
        followRedirects: true,
        maxRedirects: 3,
      })
      this.ws = ws
      this.authenticated = false

      const killTimer = setTimeout(() => {
        try { ws.close() } catch { /* ignore */ }
        updateConnection({ state: "error", error: `Connect timeout (${this.url})` })
        reject(new Error(`OpenClaw ws connect timeout (${this.url})`))
      }, this.connectTimeoutMs)

      ws.on("open", () => {
        // nothing — wait for connect.challenge
      })

      ws.on("unexpected-response", (_req, res) => {
        clearTimeout(killTimer)
        const status = res.statusCode ?? 0
        const location = res.headers?.["location"] ?? ""
        let msg: string
        if ((status === 301 || status === 302 || status === 303 || status === 307) && location.includes("auth-redirect")) {
          msg = `Gateway session token expired (HTTP ${status} → auth redirect). Update the agent URL with a fresh coder_session_token on the Connect Agent page.`
        } else if (status === 301 || status === 302 || status === 303 || status === 307) {
          msg = `Gateway redirected (HTTP ${status} → ${location.slice(0, 120)}). The session token may be expired — update the agent URL on the Connect Agent page.`
        } else {
          msg = `Unexpected server response: ${status}. The agent URL may not support WebSocket connections.`
        }
        try { ws.close() } catch { /* ignore */ }
        updateConnection({ state: "error", error: msg })
        reject(new Error(msg))
      })

      ws.on("message", async (raw) => {
        const text = typeof raw === "string" ? raw : raw.toString()
        let frame: Record<string, unknown>
        try { frame = JSON.parse(text) } catch { return }

        if (frame.type === "event" && frame.event === "connect.challenge" && !this.authenticated) {
          try {
            const grantedScopes = await this.handleChallenge(frame.payload as Record<string, unknown>)
            this.authenticated = true
            clearTimeout(killTimer)
            this.reconnectAttempts = 0
            updateConnection({
              state: "connected",
              error: null,
              grantedScopes,
              reconnectAttempt: 0,
            })
            resolve()
          } catch (err) {
            clearTimeout(killTimer)
            try { ws.close() } catch { /* ignore */ }
            updateConnection({ state: "error", error: err instanceof Error ? err.message : String(err) })
            reject(err as Error)
          }
          return
        }

        if (frame.type === "res") {
          this.handleResponse(frame as { id: string; ok?: boolean; payload?: unknown; error?: { code: number; message: string } })
          return
        }

        if (frame.type === "event") {
          const eventName = String(frame.event ?? "unknown")
          const payload = (frame.payload ?? {}) as Record<string, unknown>
          this.dispatchEvent(eventName, payload)
        }
      })

      ws.on("error", (err) => {
        if (!this.authenticated) {
          clearTimeout(killTimer)
          updateConnection({ state: "error", error: err instanceof Error ? err.message : String(err) })
          reject(err instanceof Error ? err : new Error(String(err)))
        }
      })

      ws.on("close", () => {
        this.authenticated = false
        this.ws = null
        this.subscribedSessions.clear()
        for (const [id, p] of this.pending) {
          clearTimeout(p.timer)
          p.reject(new Error("WebSocket closed"))
          this.pending.delete(id)
        }
        if (!this.intentionalClose) {
          this.scheduleReconnect()
        } else {
          updateConnection({ state: "idle", error: null, reconnectAttempt: 0 })
        }
      })
    })
  }

  private scheduleReconnect() {
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      updateConnection({ state: "error", error: "Max reconnection attempts reached" })
      return
    }
    const attempt = ++this.reconnectAttempts
    const idx = Math.min(attempt - 1, RECONNECT_DELAYS.length - 1)
    const delay = RECONNECT_DELAYS[idx]
    updateConnection({ state: "reconnecting", reconnectAttempt: attempt, error: null })
    this.emitInternal("reconnecting", { attempt, delay })

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.doConnect().catch(() => {
        // scheduleReconnect was already chained from the close handler
      })
    }, delay)
  }

  private async handleChallenge(payload: Record<string, unknown>): Promise<string[]> {
    const nonce = String(payload.nonce ?? "")
    if (!nonce) throw new Error("connect.challenge missing nonce")

    const identity = getDeviceIdentity()
    const signatureHex = identity.signHex(nonce)
    const signedAt = Date.now()

    const params: Record<string, unknown> = {
      minProtocol: 3,
      maxProtocol: 3,
      role: this.role,
      scopes: this.scopes,
      device: {
        id: identity.deviceId,
        publicKey: identity.publicKeyHex,
        signature: signatureHex,
        signedAt,
        nonce,
      },
      client: {
        id: "openclaw-control-ui",
        version: "1.0.0",
        platform: "web",
        mode: this.clientMode,
      },
      locale: "en-US",
      userAgent: "xo-cowork-web/1.0.0",
    }
    if (this.token) params.auth = { token: this.token }

    const result = (await this.sendRequest("connect", params)) as { grantedScopes?: string[] } | undefined
    return Array.isArray(result?.grantedScopes) ? (result!.grantedScopes as string[]) : this.scopes
  }

  private handleResponse(
    frame: {
      id: string
      ok?: boolean
      payload?: unknown
      error?: { code: number | string; message: string; data?: Record<string, unknown>; requestId?: string }
    }
  ) {
    const pending = this.pending.get(frame.id)
    if (!pending) return
    clearTimeout(pending.timer)
    this.pending.delete(frame.id)
    if (frame.error) {
      const code = frame.error.code ?? -32603
      const meta = (frame.error.data ?? undefined) as Record<string, unknown> | undefined
      const requestId = frame.error.requestId
        ?? (meta && typeof meta.requestId === "string" ? (meta.requestId as string) : undefined)
      pending.reject(new GatewayRequestError(frame.error.message, code, { requestId, meta }))
    } else if (frame.ok === false) {
      pending.reject(new GatewayRequestError(`RPC failed: ${JSON.stringify(frame.payload)}`, "RPC_FAILED"))
    } else {
      pending.resolve(frame.payload)
    }
  }

  private sendRequest(method: string, params: Record<string, unknown>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error("WebSocket not open"))
        return
      }
      const id = String(++this.requestId)
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`RPC timeout: ${method}`))
      }, this.requestTimeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.ws.send(JSON.stringify({ type: "req", id, method, params }))
    })
  }

  async request<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    await this.ensureConnected()
    return this.sendRequest(method, params) as Promise<T>
  }

  /**
   * Call each method in turn, swallowing only "method not found" errors.
   * Lets cron RPCs degrade gracefully across gateway revisions that use
   * different method names (cron.create | cron.add | scheduler.create, …).
   */
  async requestWithFallback<T = unknown>(
    methods: readonly string[],
    params: Record<string, unknown>
  ): Promise<T> {
    let lastErr: unknown
    for (const m of methods) {
      try {
        return (await this.request(m, params)) as T
      } catch (err) {
        if (err instanceof GatewayRequestError && err.isMethodNotFound) {
          lastErr = err
          continue
        }
        throw err
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error("All fallback methods failed")
  }

  // ─── Sessions ───────────────────────────────────────────────

  async listSessions(limit = 100): Promise<GatewaySessionSummary[]> {
    const res = await this.request<{ sessions?: unknown[] } | unknown[]>("sessions.list", { limit })
    const rows = Array.isArray(res) ? res : (res?.sessions ?? [])
    return (rows as Record<string, unknown>[]).map((r) => normaliseSession(r))
  }

  async resolveSessionKey(preferredKey?: string): Promise<string> {
    const res = await this.request<{ key?: string }>("sessions.resolve", {
      key: preferredKey ?? "",
      includeGlobal: true,
      includeUnknown: true,
    })
    return String(res?.key ?? preferredKey ?? "")
  }

  createChatSession(): Promise<string> {
    return this.resolveSessionKey("chat")
  }

  createCoworkSession(): Promise<string> {
    return this.resolveSessionKey("cowork")
  }

  async patchSession(
    sessionKey: string,
    updates: { model?: string | null; title?: string | null }
  ): Promise<void> {
    await this.request("sessions.patch", { key: sessionKey, ...updates })
  }

  async deleteSession(sessionKey: string): Promise<void> {
    await this.request("sessions.delete", { key: sessionKey })
  }

  async getHistory(sessionKey: string, limit = 100): Promise<GatewayChatMessage[]> {
    const res = await this.request<{ messages?: unknown[] } | unknown[]>("chat.history", {
      sessionKey,
      limit,
    })
    const rows = Array.isArray(res) ? res : (res?.messages ?? [])
    return (rows as Record<string, unknown>[]).map((r) => normaliseChatMessage(r))
  }

  // ─── Models ─────────────────────────────────────────────────

  async listModels(): Promise<GatewayModelChoice[]> {
    const res = await this.request<{ models?: unknown[] } | unknown[]>("models.list", {})
    const rows = Array.isArray(res) ? res : (res?.models ?? [])
    return (rows as Record<string, unknown>[]).map((r) => normaliseModel(r))
  }

  async getSessionModel(sessionKey: string): Promise<string | null> {
    const res = await this.request<{ model?: string | null }>("sessions.resolve", {
      key: sessionKey,
      includeGlobal: true,
      includeUnknown: true,
    })
    return res?.model ?? null
  }

  setSessionModel(sessionKey: string, modelValue: string | null): Promise<void> {
    return this.patchSession(sessionKey, { model: modelValue })
  }

  setSessionTitle(sessionKey: string, title: string | null): Promise<void> {
    return this.patchSession(sessionKey, { title })
  }

  // ─── Cron ───────────────────────────────────────────────────

  async listCronJobs(): Promise<GatewayCronJob[]> {
    const res = await this.requestWithFallback<{ jobs?: unknown[] } | unknown[]>(
      ["cron.list", "scheduler.list"],
      {}
    )
    const rows = Array.isArray(res) ? res : (res?.jobs ?? [])
    return (rows as Record<string, unknown>[]).map((r) => normaliseCronJob(r))
  }

  async createCronJob(input: GatewayCreateCronJobInput): Promise<string | null> {
    const res = await this.requestWithFallback<{ id?: string } | string | null>(
      ["cron.create", "cron.add", "scheduler.create"],
      input as unknown as Record<string, unknown>
    )
    if (typeof res === "string") return res
    if (res && typeof res === "object" && typeof res.id === "string") return res.id
    return null
  }

  async updateCronJob(input: GatewayUpdateCronJobInput): Promise<void> {
    await this.requestWithFallback(
      ["cron.update", "cron.patch", "cron.set", "scheduler.update"],
      input as unknown as Record<string, unknown>
    )
  }

  async deleteCronJob(id: string): Promise<void> {
    await this.requestWithFallback(
      ["cron.delete", "cron.remove", "scheduler.delete"],
      { id }
    )
  }

  // ─── Tools ──────────────────────────────────────────────────

  async fetchToolsCatalog(): Promise<GatewayToolsCatalog> {
    const res = await this.request<{ tools?: unknown[] } | unknown[]>("tools.catalog", {})
    const rows = Array.isArray(res) ? res : (res?.tools ?? [])
    const tools: GatewayToolEntry[] = (rows as Record<string, unknown>[]).map((r) => normaliseTool(r))
    return { tools }
  }

  close() {
    this.intentionalClose = true
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    this.authenticated = false
    this.subscribedSessions.clear()
    if (this.ws) {
      try { this.ws.close() } catch { /* ignore */ }
      this.ws = null
    }
    updateConnection({ state: "idle", error: null, reconnectAttempt: 0 })
  }
}

// ─── Response normalisers ────────────────────────────────────

function pickString(obj: Record<string, unknown>, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === "string") return v
  }
  return undefined
}

function pickNumber(obj: Record<string, unknown>, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = obj[k]
    if (typeof v === "number" && Number.isFinite(v)) return v
  }
  return undefined
}

function normaliseSession(r: Record<string, unknown>): GatewaySessionSummary {
  return {
    key: pickString(r, "key", "sessionKey", "id") ?? "",
    kind: pickString(r, "kind", "type"),
    model: (r.model as string | null | undefined) ?? null,
    title: (r.title as string | null | undefined) ?? null,
    updatedMs: pickNumber(r, "updatedMs", "updatedAt", "updated_at"),
    messageCount: pickNumber(r, "messageCount", "message_count", "messages"),
  }
}

function normaliseChatMessage(r: Record<string, unknown>): GatewayChatMessage {
  const role = String(r.role ?? "agent") as GatewayChatMessage["role"]
  return {
    id: pickString(r, "id", "messageId") ?? `msg_${Math.random().toString(36).slice(2, 10)}`,
    role: role === "user" || role === "system" ? role : "agent",
    text: pickString(r, "text", "content", "message", "body") ?? "",
    createdMs: pickNumber(r, "createdMs", "createdAt", "ts", "timestamp") ?? Date.now(),
  }
}

function normaliseModel(r: Record<string, unknown>): GatewayModelChoice {
  const value = pickString(r, "value", "id", "model") ?? ""
  const label = pickString(r, "label", "name", "displayName") ?? value
  return {
    value,
    label,
    provider: pickString(r, "provider", "vendor"),
  }
}

function normaliseCronJob(r: Record<string, unknown>): GatewayCronJob {
  return {
    id: pickString(r, "id", "jobId") ?? "",
    name: pickString(r, "name", "title") ?? "",
    schedule: pickString(r, "schedule", "cron", "expression") ?? "",
    target: pickString(r, "target", "agent", "route") ?? "",
    state: pickString(r, "state", "status"),
    params: (r.params as Record<string, unknown> | undefined) ?? undefined,
    lastRunMs: pickNumber(r, "lastRunMs", "lastRunAt", "last_run"),
    nextRunMs: pickNumber(r, "nextRunMs", "nextRunAt", "next_run"),
  }
}

function normaliseTool(r: Record<string, unknown>): GatewayToolEntry {
  const pluginId = pickString(r, "pluginId", "plugin")
  return {
    name: pickString(r, "name", "tool") ?? "",
    description: pickString(r, "description", "summary"),
    source: pluginId ? "plugin" : "core",
    pluginId,
    schema: (r.schema as Record<string, unknown> | undefined) ?? (r.inputSchema as Record<string, unknown> | undefined),
  }
}

// ─── Per-config connection cache ─────────────────────────────

const cache = new Map<string, OpenClawWsClient>()

export function getWsClient(opts: WsClientOptions): OpenClawWsClient {
  const key = `${normalizeWsUrl(opts.url)}::${opts.token ?? ""}::${opts.role ?? ""}::${(opts.scopes ?? []).join(",")}::${opts.clientMode ?? ""}`
  let client = cache.get(key)
  if (!client) {
    client = new OpenClawWsClient(opts)
    cache.set(key, client)
  }
  return client
}
