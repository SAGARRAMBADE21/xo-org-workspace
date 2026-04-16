import { NextResponse } from "next/server"
import { listAgents } from "../../../lib/openclaw-store"
import { isWsStyleUrl } from "../../../lib/openclaw-agent-transport"

/**
 * GET /api/openclaw/agents/ws-candidates
 *
 * Returns registered agents whose URL looks like an OpenClaw v3 gateway
 * (i.e. suitable for browser-direct WebSocket connection). Exposed so the
 * client-side `<GatewayAutoConnect>` can build an ephemeral profile when
 * no explicit profile has been activated.
 */
export async function GET() {
  const agents = listAgents()
    .filter((a) => a.url && isWsStyleUrl(a.url))
    .map((a) => ({
      agentId: a.agentId,
      name: a.name,
      url: a.url,
      // `webhookAuthHeader` may be a raw token or "Bearer X"; strip scheme.
      token: (a.webhookAuthHeader ?? "").replace(/^bearer\s+/i, "").trim() || null,
    }))
  return NextResponse.json({ ok: true, agents })
}
