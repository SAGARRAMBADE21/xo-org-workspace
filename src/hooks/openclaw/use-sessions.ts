"use client"

import { useCallback, useEffect } from "react"
import { useSessionsStore } from "@/stores/openclaw-sessions-store"
import { useConnectionStore } from "@/stores/openclaw-connection-store"
import { useProfilesStore } from "@/stores/openclaw-profiles-store"
import { useGateway } from "@/hooks/openclaw/use-gateway"
import type { GatewaySessionSummary } from "@/types/openclaw"

/**
 * Normalise the variety of shapes gateways return for a "list of sessions"
 * RPC. Known variants:
 *   - direct array: `[...]`
 *   - `{ sessions: [...] }`
 *   - `{ items: [...] }`
 *   - `{ details: { sessions: [...] } }` (legacy `sessions_list` tool)
 *   - `{ groups: [{ items: [...] }] }` (grouped shape)
 */
function extractRows(result: unknown): unknown[] | null {
  if (!result) return null
  if (Array.isArray(result)) return result
  if (typeof result !== "object") return null
  const r = result as Record<string, unknown>

  // Fast-path common wrappers.
  const fastKeys = ["sessions", "items", "rows", "data", "entries", "keys"]
  for (const k of fastKeys) {
    if (Array.isArray(r[k])) return r[k] as unknown[]
  }

  // Nested: { details: { sessions: [...] } } and tool-response shapes like
  //   { result: { details: { sessions: [...] } } }
  //   { details: { sessions: [...], count: N } }  (tools.invoke for sessions_list)
  for (const k of ["details", "result", "payload", "data"]) {
    const inner = r[k] as Record<string, unknown> | undefined
    if (inner && typeof inner === "object") {
      for (const f of fastKeys) {
        if (Array.isArray(inner[f])) return inner[f] as unknown[]
      }
      // One more level deep for wrapped tool responses.
      for (const k2 of ["details", "result", "payload", "data"]) {
        const deeper = inner[k2] as Record<string, unknown> | undefined
        if (deeper && typeof deeper === "object") {
          for (const f of fastKeys) {
            if (Array.isArray(deeper[f])) return deeper[f] as unknown[]
          }
        }
      }
    }
  }

  // Grouped shape: { groups: [{items:[...]}] } or { byGroup: { main: [...] } }.
  if (Array.isArray(r.groups)) {
    const out: unknown[] = []
    for (const g of r.groups as Array<Record<string, unknown>>) {
      if (Array.isArray(g.items)) out.push(...g.items)
      else if (Array.isArray(g.sessions)) out.push(...g.sessions)
    }
    return out
  }
  const byGroup = r.byGroup as Record<string, unknown> | undefined
  if (byGroup && typeof byGroup === "object") {
    const out: unknown[] = []
    for (const v of Object.values(byGroup)) {
      if (Array.isArray(v)) out.push(...v)
    }
    return out
  }

  // Last-resort: object whose values are session records, e.g. {key1:{...},...}
  const values = Object.values(r)
  const allObjects = values.length > 0 && values.every((v) => v && typeof v === "object" && !Array.isArray(v))
  if (allObjects) return values

  return null
}

/**
 * Session management. Prefers the live browser-direct gateway client
 * when connected (same socket the chat uses); falls back to the
 * server-side REST proxy for admin contexts where no browser connection
 * exists.
 */
export function useSessions(pollMs = 0) {
  const sessions = useSessionsStore((s) => s.sessions)
  const activeSessionKey = useSessionsStore((s) => s.activeSessionKey)
  const setAll = useSessionsStore((s) => s.setAll)
  const upsert = useSessionsStore((s) => s.upsert)
  const removeStore = useSessionsStore((s) => s.remove)
  const setActive = useSessionsStore((s) => s.setActive)

  const client = useConnectionStore((s) => s.client)
  const chatService = useConnectionStore((s) => s.services?.chat)
  const activeProfileId = useProfilesStore((s) => s.activeProfileId)
  const profiles = useProfilesStore((s) => s.profiles)
  const { connect, connectWithProfile } = useGateway()

  /**
   * Ensure a live browser-direct client exists. Mirrors the auto-connect
   * fallback in use-chat.ts so session actions don't fail just because
   * the user opened the drawer before the auto-connect finished.
   */
  const ensureLiveClient = useCallback(async () => {
    let live = useConnectionStore.getState().client
    if (live && live.isConnected) return live

    const active = activeProfileId ? profiles.find((p) => p.id === activeProfileId) : undefined
    if (active && active.mode === "ws") {
      await connect(active.id)
    } else {
      try {
        const res = await fetch("/api/openclaw/agents/ws-candidates", { cache: "no-store" })
        const data = (await res.json()) as { ok: boolean; agents?: Array<{ url: string; token: string | null; name: string }> }
        const cand = data.ok ? data.agents?.[0] : undefined
        if (cand) {
          await connectWithProfile({
            id: null,
            name: cand.name,
            url: cand.url,
            token: cand.token,
            role: "operator",
            scopes: ["operator.read", "operator.write"],
            clientMode: "ui",
          })
        }
      } catch { /* surfaced via store error */ }
    }
    live = useConnectionStore.getState().client
    return live && live.isConnected ? live : null
  }, [activeProfileId, profiles, connect, connectWithProfile])

  const normaliseSession = (row: Record<string, unknown>): GatewaySessionSummary => ({
    key: String(row.key ?? row.sessionKey ?? row.id ?? ""),
    kind: typeof row.kind === "string" ? row.kind : (typeof row.type === "string" ? row.type : undefined),
    model: (row.model as string | null | undefined) ?? null,
    title: (row.title as string | null | undefined) ?? null,
    updatedMs: typeof row.updatedMs === "number" ? row.updatedMs : (typeof row.updatedAt === "number" ? row.updatedAt : undefined),
    messageCount: typeof row.messageCount === "number" ? row.messageCount : (typeof row.messages === "number" ? row.messages : undefined),
  })

  const refresh = useCallback(async () => {
    // Primary path: ask the live browser client directly. Gateway builds
    // disagree on RPC names / result shapes, so try a wide matrix.
    if (client && client.isConnected) {
      // Derive the session "group" from the configured URL (e.g. ?session=main)
      // so we can try `sessions.list { group }` / `{ session }` variants.
      let group: string | undefined
      try {
        const u = new URL((client as unknown as { ["activeUrl"]?: string }).activeUrl ?? "")
        group = u.searchParams.get("session") ?? undefined
      } catch { /* ignore */ }

      const methods: Array<{ name: string; params: Record<string, unknown> }> = [
        // The Openclaw gateway exposes session listing as a TOOL named
        // `sessions_list` (underscore), invoked through `tools.invoke` /
        // `tools.call`. This is the variant that actually works against
        // the jarvis gateway — confirmed via its /tools/invoke HTTP surface.
        { name: "tools.invoke", params: { tool: "sessions_list", args: {} } },
        { name: "tools.call", params: { tool: "sessions_list", args: {} } },
        { name: "tools.run", params: { tool: "sessions_list", args: {} } },
        // Relay-style direct JSON-RPC (other gateway builds).
        { name: "sessions.list", params: { limit: 200 } },
        { name: "sessions.list", params: {} },
        ...(group
          ? [
              { name: "sessions.list", params: { group, limit: 200 } },
              { name: "sessions.list", params: { session: group, limit: 200 } },
            ]
          : []),
        { name: "sessions.all", params: { limit: 200 } },
        { name: "sessions.messages.list", params: {} },
        { name: "sessions.index", params: {} },
        { name: "sessions.get", params: {} },
      ]

      let rows: unknown[] | null = null
      let lastErr: unknown = null
      let winningMethod = ""
      for (const m of methods) {
        try {
          const result = await client.request(m.name, m.params)
          const extracted = extractRows(result)
          if (extracted && extracted.length > 0) {
            rows = extracted
            winningMethod = m.name
            break
          }
          if (extracted && rows === null) {
            // empty array — keep but continue looking for a non-empty result.
            rows = extracted
            winningMethod = m.name
          }
        } catch (err) {
          lastErr = err
          continue
        }
      }

      if (typeof window !== "undefined" && typeof console !== "undefined") {
        console.debug("[useSessions] refresh", { winningMethod, rows: rows?.length ?? null, lastErr })
      }

      if (rows) {
        const list = (rows as Record<string, unknown>[]).map(normaliseSession).filter((s) => s.key)
        setAll(list)
        if (chatService) {
          const current = chatService.getSessionKey()
          if (current && !list.some((s) => s.key === current)) {
            upsert({ key: current, kind: "chat" })
          }
        }
        return
      }

      if (lastErr) console.warn("[useSessions] gateway sessions.list failed:", lastErr)
      // Still seed the current session so the drawer isn't empty.
      if (chatService) {
        const current = chatService.getSessionKey()
        if (current) upsert({ key: current, kind: "chat" })
      }
      return
    }

    try {
      const res = await fetch("/api/openclaw/sessions", { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; sessions?: GatewaySessionSummary[] }
      if (data.ok) setAll(data.sessions ?? [])
    } catch { /* transient */ }
  }, [client, chatService, setAll, upsert])

  useEffect(() => {
    refresh()
    if (pollMs > 0) {
      const t = setInterval(refresh, pollMs)
      return () => clearInterval(t)
    }
  }, [refresh, pollMs])

  const createSession = useCallback(
    async (kind: "chat" | "cowork") => {
      const live = await ensureLiveClient()
      if (live) {
        const result = await live.request("sessions.resolve", {
          key: kind,
          includeGlobal: true,
          includeUnknown: true,
        })
        const key = String((result as { key?: string })?.key ?? "")
        if (!key) throw new Error("sessions.resolve returned no key")
        upsert({ key, kind })
        setActive(key)
        return key
      }
      const res = await fetch("/api/openclaw/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind }),
      })
      const data = await res.json()
      if (data.ok && data.sessionKey) {
        upsert({ key: data.sessionKey, kind })
        return data.sessionKey as string
      }
      throw new Error(data.error ?? "No gateway available — connect an agent first.")
    },
    [ensureLiveClient, upsert, setActive]
  )

  const rename = useCallback(async (sessionKey: string, title: string | null) => {
    const live = await ensureLiveClient()
    if (live) {
      await live.request("sessions.patch", { key: sessionKey, title })
      upsert({ key: sessionKey, title })
      return
    }
    const res = await fetch(`/api/openclaw/sessions/${encodeURIComponent(sessionKey)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? "Failed to rename")
    upsert({ key: sessionKey, title })
  }, [ensureLiveClient, upsert])

  const deleteSession = useCallback(async (sessionKey: string) => {
    const live = await ensureLiveClient()
    if (live) {
      await live.request("sessions.delete", { key: sessionKey })
      removeStore(sessionKey)
      return
    }
    const res = await fetch(`/api/openclaw/sessions/${encodeURIComponent(sessionKey)}`, { method: "DELETE" })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? "Failed to delete")
    removeStore(sessionKey)
  }, [ensureLiveClient, removeStore])

  return {
    sessions,
    activeSessionKey,
    setActive,
    refresh,
    createChat: () => createSession("chat"),
    createCowork: () => createSession("cowork"),
    rename,
    deleteSession,
  }
}
