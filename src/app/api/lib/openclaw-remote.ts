/**
 * Remote OpenClaw configuration + chat transport.
 *
 * Resolution order:
 *   1. Active profile from openclaw-profiles-store (if any)
 *   2. Env vars (OPENCLAW_REMOTE_URL / _TOKEN / _MODE / _HEADERS / _TIMEOUT
 *                OPENCLAW_REMOTE_ROLE / _SCOPES / _CLIENT_MODE)
 *   3. Legacy env vars OPENCLAW_GATEWAY_URL / _TOKEN
 *
 * Supports three transport modes:
 *   - direct         POST /invoke with Paperclip-style payload
 *   - gateway_proxy  POST /tools/invoke { tool: "chat", args }
 *   - ws             Gateway v3 JSON-RPC over WebSocket (streaming, Ed25519 device auth)
 */

import { getActiveProfile } from "./openclaw-profiles-store"
import { deepExtractText, reconcileDelta, extractUsage, type TokenUsage } from "./openclaw-extract"

export type RemoteMode = "direct" | "gateway_proxy" | "ws"

export interface RemoteGatewayConfig {
  url: string
  token: string
  mode: RemoteMode
  headers: Record<string, string>
  timeoutSec: number
  role: string
  scopes: string[]
  clientMode: string
}

function parseHeaders(raw: string | undefined): Record<string, string> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Record<string, string>
    if (parsed && typeof parsed === "object") return parsed
  } catch { /* ignore bad JSON */ }
  return {}
}

function parseScopes(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined
  return raw.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean)
}

const DEFAULT_SCOPES = ["operator.read", "operator.write"]

export function getRemoteGateway(): RemoteGatewayConfig | null {
  const profile = getActiveProfile()
  if (profile) {
    return {
      url: profile.url.replace(/\/+$/, ""),
      token: profile.token ?? "",
      mode: (profile.mode as RemoteMode) ?? "ws",
      headers: {},
      timeoutSec: profile.timeoutSec ?? 30,
      role: profile.role ?? "operator",
      scopes: profile.scopes?.length ? profile.scopes : DEFAULT_SCOPES,
      clientMode: profile.clientMode ?? "ui",
    }
  }

  const url = process.env.OPENCLAW_REMOTE_URL || process.env.OPENCLAW_GATEWAY_URL
  if (!url) return null

  const token = process.env.OPENCLAW_REMOTE_TOKEN || process.env.OPENCLAW_GATEWAY_TOKEN || ""
  const mode = (process.env.OPENCLAW_REMOTE_MODE as RemoteMode) || "direct"
  const headers = parseHeaders(process.env.OPENCLAW_REMOTE_HEADERS)
  const timeoutSec = Number(process.env.OPENCLAW_REMOTE_TIMEOUT) || 30
  const role = process.env.OPENCLAW_REMOTE_ROLE || "operator"
  const scopes = parseScopes(process.env.OPENCLAW_REMOTE_SCOPES) ?? DEFAULT_SCOPES
  const clientMode = process.env.OPENCLAW_REMOTE_CLIENT_MODE || "ui"

  return {
    url: url.replace(/\/+$/, ""),
    token,
    mode: mode === "gateway_proxy" || mode === "ws" ? mode : "direct",
    headers,
    timeoutSec,
    role,
    scopes,
    clientMode,
  }
}

export function remoteInvokePath(cfg: RemoteGatewayConfig): string {
  return cfg.mode === "gateway_proxy" ? `${cfg.url}/tools/invoke` : `${cfg.url}/invoke`
}

export function remoteAuthHeaders(cfg: RemoteGatewayConfig): Record<string, string> {
  const h: Record<string, string> = {
    "Content-Type": "application/json",
    ...cfg.headers,
  }
  if (cfg.token) {
    h["Authorization"] = `Bearer ${cfg.token}`
    h["x-openclaw-token"] = cfg.token
  }
  return h
}

export interface RemoteChatResult {
  ok: boolean
  response?: string
  sessionId?: string
  usage?: TokenUsage | null
  error?: string
}

async function wsChat(
  cfg: RemoteGatewayConfig,
  args: { agentId: string; sessionKey: string; message: string; runId: string }
): Promise<RemoteChatResult> {
  const { getWsClient } = await import("./openclaw-ws")
  const client = getWsClient({
    url: cfg.url,
    token: cfg.token,
    role: cfg.role,
    scopes: cfg.scopes,
    clientMode: cfg.clientMode,
  })

  let accumulated = ""
  let sessionId: string | undefined
  let usage: TokenUsage | null = null
  let completed = false
  let hasReceivedAny = false

  // Cleanup handle so we can cancel timers if the try/catch exits early
  let cleanupTimers: () => void = () => {}

  const isTextEvent = (name: string) =>
    name === "session.message" ||
    name === "chat.delta" ||
    name === "streaming.delta" ||
    name === "chat.message" ||
    name === "agent.message" ||
    name === "message" ||
    name === "chat"

  const isFinalEvent = (name: string) =>
    name === "chat.final" ||
    name === "chat.complete" ||
    name === "streaming.complete"

  const completion = new Promise<void>((resolve, reject) => {
    const hardMs = cfg.timeoutSec * 1000
    let idleTimer: ReturnType<typeof setTimeout> | null = null

    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer)
      idleTimer = setTimeout(() => {
        if (!completed) {
          completed = true
          unsubscribe()
          resolve()
        }
      }, 5000)
    }

    const hardTimer = setTimeout(() => {
      if (!completed) {
        completed = true
        unsubscribe()
        reject(new Error("Remote gateway chat timed out"))
      }
    }, hardMs)

    // Expose cleanup so we can cancel timers if we exit the try/catch early
    cleanupTimers = () => {
      completed = true
      clearTimeout(hardTimer)
      if (idleTimer) clearTimeout(idleTimer)
      unsubscribe()
    }

    const unsubscribe = client.onEvent((payload, eventName) => {
      if (typeof payload.sessionId === "string") sessionId = payload.sessionId

      const incomingUsage = extractUsage(payload)
      if (incomingUsage) usage = incomingUsage

      if (isTextEvent(eventName) || isFinalEvent(eventName)) {
        hasReceivedAny = true
        const text = deepExtractText(payload)
        if (text) {
          const { emit, accumulated: next } = reconcileDelta(accumulated, text)
          accumulated = next
          if (emit) resetIdle()
        } else {
          resetIdle()
        }
      }

      if (isFinalEvent(eventName)) {
        if (!completed) {
          completed = true
          clearTimeout(hardTimer)
          if (idleTimer) clearTimeout(idleTimer)
          unsubscribe()
          resolve()
        }
      }
    })

    // No pre-start idle timer: wait until we actually see something before
    // starting the 5 s silence countdown so slow gateways don't return
    // empty strings.
    void hasReceivedAny
  })

  // Prevent unhandled rejection if we exit early (e.g. WS connect fails
  // before we ever reach `await completion`).
  completion.catch(() => {})

  try {
    await client.ensureSubscribed(args.sessionKey)
    const rpcResult = (await client.request("chat.send", {
      sessionKey: args.sessionKey,
      message: args.message,
      idempotencyKey: args.runId,
    })) as unknown
    // Some gateways return the full response synchronously on the RPC itself.
    if (rpcResult && typeof rpcResult === "object") {
      const r = rpcResult as Record<string, unknown>
      const immediate = deepExtractText(r)
      if (immediate && !accumulated) accumulated = immediate
      if (typeof r.sessionId === "string") sessionId = r.sessionId
      const immediateUsage = extractUsage(r)
      if (immediateUsage) usage = immediateUsage
    }
    await completion
    return { ok: true, response: accumulated, sessionId, usage }
  } catch (err) {
    // Cancel any pending timers so they don't fire after we've returned
    cleanupTimers()
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/** Send a chat message through the configured remote OpenClaw gateway. */
export async function remoteChat(
  cfg: RemoteGatewayConfig,
  args: { agentId: string; sessionKey: string; message: string; runId: string }
): Promise<RemoteChatResult> {
  if (cfg.mode === "ws") return wsChat(cfg, args)

  const url = remoteInvokePath(cfg)
  const headers = remoteAuthHeaders(cfg)

  const body =
    cfg.mode === "gateway_proxy"
      ? {
          tool: "chat",
          args: {
            agentId: args.agentId,
            sessionKey: args.sessionKey,
            message: args.message,
            runId: args.runId,
          },
        }
      : {
          message: args.message,
          paperclip: {
            runId: args.runId,
            agentId: args.agentId,
            sessionKey: args.sessionKey,
            wakeReason: "chat",
          },
        }

  try {
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(cfg.timeoutSec * 1000),
    })
    const text = await res.text()
    if (!res.ok) return { ok: false, error: `Remote HTTP ${res.status}: ${text.slice(0, 400)}` }

    let data: unknown = null
    try { data = JSON.parse(text) } catch { /* non-JSON */ }

    if (data && typeof data === "object") {
      const d = data as Record<string, unknown>
      const inner = (d.result ?? d.data ?? d) as Record<string, unknown>
      const response =
        (inner.response as string) ??
        (inner.text as string) ??
        (inner.message as string) ??
        (typeof d.result === "string" ? (d.result as string) : undefined)
      const sessionId = (inner.sessionId as string) ?? (d.sessionId as string)
      const usage = extractUsage(d) ?? extractUsage(inner)
      if (response) return { ok: true, response, sessionId, usage }
    }

    return { ok: true, response: text }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
}

/** Quick reachability probe for the remote gateway (HTTP only). */
export async function remoteProbe(cfg: RemoteGatewayConfig): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now()
  try {
    const res = await fetch(`${cfg.url}/health`, {
      headers: remoteAuthHeaders(cfg),
      signal: AbortSignal.timeout(5000),
    })
    return { ok: res.ok, latencyMs: Date.now() - start, error: res.ok ? undefined : `HTTP ${res.status}` }
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - start, error: err instanceof Error ? err.message : String(err) }
  }
}
