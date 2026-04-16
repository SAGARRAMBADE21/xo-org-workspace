/**
 * Process-local connection state for the single remote OpenClaw gateway.
 *
 * `OpenClawWsClient` reports lifecycle transitions here; the SSE route
 * (`/api/openclaw/events`) and the polling status route
 * (`/api/openclaw/remote`) read from this store so the browser doesn't
 * need to re-probe the gateway to notice a disconnect.
 */

export type ConnectionState = "idle" | "connecting" | "connected" | "error" | "reconnecting"

export interface ConnectionInfo {
  state: ConnectionState
  error: string | null
  grantedScopes: string[]
  reconnectAttempt: number
  updatedAt: number
}

type Listener = (info: ConnectionInfo) => void

let info: ConnectionInfo = {
  state: "idle",
  error: null,
  grantedScopes: [],
  reconnectAttempt: 0,
  updatedAt: Date.now(),
}
const listeners = new Set<Listener>()

export function getConnectionInfo(): ConnectionInfo {
  return info
}

export function updateConnection(partial: Partial<ConnectionInfo>) {
  info = { ...info, ...partial, updatedAt: Date.now() }
  for (const l of listeners) {
    try { l(info) } catch { /* ignore */ }
  }
}

export function subscribeConnection(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
