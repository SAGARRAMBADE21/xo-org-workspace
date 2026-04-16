/**
 * Decide, per agent, whether to reach the agent over HTTP webhook or over
 * the OpenClaw Gateway v3 WebSocket.
 *
 * Remote Openclaw agents expose their gateway over Coder-proxied HTTPS URLs
 * that look like HTTP but only accept a WebSocket upgrade (common shape:
 * `https://<gateway>.dev.workspace.<host>/chat?coder_session_token=…`).
 * Posting JSON at that URL yields a 404 because the `/chat` path exists
 * only to carry the session token for the upgrade.
 *
 * Detecting these URLs lets us bypass the webhook adapter and route the
 * chat through the same v3 WS client we use for the env-driven remote
 * gateway, matching the Remote Openclaw browser client's normalisation.
 */

import type { OpenClawAgent } from "./openclaw-store"
import type { RemoteGatewayConfig } from "./openclaw-remote"

/**
 * Does this URL point to an OpenClaw v3 gateway that requires WebSocket?
 *
 * Matches:
 *   - Explicit `ws://` or `wss://` schemes
 *   - Coder-proxied gateways: HTTPS URLs with `coder_session_token` query param
 *     (these serve an HTML landing page on plain HTTP and only work via WS upgrade)
 */
export function isWsStyleUrl(url: string): boolean {
  const lower = url.toLowerCase()
  if (lower.startsWith("ws://") || lower.startsWith("wss://")) return true
  try {
    const u = new URL(url)
    if (u.searchParams.has("coder_session_token")) return true
  } catch { /* ignore */ }
  return false
}

/** Build a RemoteGatewayConfig from a per-agent webhook record. */
export function agentToRemoteConfig(agent: OpenClawAgent): RemoteGatewayConfig {
  // Auth: the stored `webhookAuthHeader` may be a raw token ("paper-claw")
  // or a full "Bearer xyz" header. Strip the scheme so the v3 handshake
  // passes just the token to the gateway's `auth.token` field.
  let token = agent.webhookAuthHeader ?? ""
  if (token.toLowerCase().startsWith("bearer ")) token = token.slice("bearer ".length).trim()

  return {
    url: agent.url,
    token,
    mode: "ws",
    headers: agent.customHeaders ?? {},
    timeoutSec: agent.timeoutSec ?? 30,
    role: "operator",
    scopes: ["operator.read", "operator.write"],
    clientMode: "ui",
  }
}
