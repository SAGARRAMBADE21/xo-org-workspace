/**
 * Resolve a ws-mode OpenClaw client for a given HTTP request.
 *
 * Priority order:
 *   1. `agentId` query/body param → per-agent v3 URL (if ws-shaped)
 *   2. Env / active profile remote gateway in ws mode
 *
 * Returns the client + config or an error object ready to be JSON-encoded.
 */

import type { OpenClawWsClient } from "./openclaw-ws"
import { getWsClient } from "./openclaw-ws"
import { getRemoteGateway, type RemoteGatewayConfig } from "./openclaw-remote"
import { getAgent } from "./openclaw-store"
import { agentToRemoteConfig, isWsStyleUrl } from "./openclaw-agent-transport"

export interface ResolvedWsClient {
  client: OpenClawWsClient
  cfg: RemoteGatewayConfig
}

export function resolveWsClient(agentId?: string): ResolvedWsClient | { error: string; status: number } {
  if (agentId) {
    const agent = getAgent(agentId)
    if (agent?.url && isWsStyleUrl(agent.url)) {
      const cfg = agentToRemoteConfig(agent)
      return {
        cfg,
        client: getWsClient({
          url: cfg.url,
          token: cfg.token,
          role: cfg.role,
          scopes: cfg.scopes,
          clientMode: cfg.clientMode,
        }),
      }
    }
  }

  const cfg = getRemoteGateway()
  if (!cfg) return { error: "No remote gateway configured", status: 400 }
  if (cfg.mode !== "ws") return { error: "Gateway mode must be \"ws\" for this RPC", status: 400 }
  return {
    cfg,
    client: getWsClient({
      url: cfg.url,
      token: cfg.token,
      role: cfg.role,
      scopes: cfg.scopes,
      clientMode: cfg.clientMode,
    }),
  }
}

export function errorPayload(err: unknown): { error: string; code?: string; requestId?: string } {
  if (err && typeof err === "object" && "code" in err) {
    const e = err as { code?: string; message?: string; requestId?: string }
    return {
      error: e.message ? `[${e.code}] ${e.message}` : String(e.code ?? "error"),
      code: e.code,
      requestId: e.requestId,
    }
  }
  return { error: err instanceof Error ? err.message : String(err) }
}
