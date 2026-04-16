/**
 * In-memory queue of pending approval requests from the remote gateway.
 *
 * Shared between the REST approvals route (polling) and the SSE events route
 * (push) so both expose the same set of items. Auto-wires a single WS event
 * handler when a ws-mode remote gateway is configured.
 */

import { getRemoteGateway } from "./openclaw-remote"
import { getWsClient } from "./openclaw-ws"

export interface PendingApproval {
  id: string
  action: string
  description?: string
  riskLevel?: string
  details?: Record<string, unknown>
  receivedAt: number
}

const pending = new Map<string, PendingApproval>()
const listeners = new Set<(req: PendingApproval) => void>()
let wired = false

export function getPendingApprovals(): PendingApproval[] {
  return Array.from(pending.values())
}

export function deletePendingApproval(id: string): boolean {
  return pending.delete(id)
}

export function onNewApproval(listener: (req: PendingApproval) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function wireApprovalStream(): void {
  if (wired) return
  const cfg = getRemoteGateway()
  if (!cfg || cfg.mode !== "ws") return
  const client = getWsClient({
    url: cfg.url,
    token: cfg.token,
    role: cfg.role,
    scopes: cfg.scopes,
    clientMode: cfg.clientMode,
  })
  client.onEvent((payload, eventName) => {
    if (eventName !== "approval.request") return
    const id = String(payload.id ?? "")
    if (!id) return
    const entry: PendingApproval = {
      id,
      action: String(payload.action ?? ""),
      description: payload.description as string | undefined,
      riskLevel: payload.riskLevel as string | undefined,
      details: (payload.details ?? {}) as Record<string, unknown>,
      receivedAt: Date.now(),
    }
    pending.set(id, entry)
    for (const l of listeners) {
      try { l(entry) } catch { /* ignore */ }
    }
  })
  client.ensureConnected().catch(() => { /* surfaced on next call */ })
  wired = true
}
