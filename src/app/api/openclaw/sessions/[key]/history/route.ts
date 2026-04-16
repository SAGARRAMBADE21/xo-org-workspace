import { NextResponse } from "next/server"
import { errorPayload, resolveWsClient } from "../../../../lib/openclaw-resolve"
import { gatewayToolInvoke } from "../../../../lib/openclaw-gateway"
import { getRemoteGateway } from "../../../../lib/openclaw-remote"

export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params
  const url = new URL(req.url)
  const limit = Number(url.searchParams.get("limit")) || 100
  const agentId = url.searchParams.get("agentId") ?? undefined

  // Prefer v3 chat.history when a ws client is resolvable.
  const r = resolveWsClient(agentId)
  if ("client" in r) {
    try {
      const messages = await r.client.getHistory(key, limit)
      return NextResponse.json({ ok: true, source: "v3", messages })
    } catch (err) {
      return NextResponse.json({ ok: false, messages: [], ...errorPayload(err) }, { status: 502 })
    }
  }

  // Legacy: tool-invoke fallback.
  const cfg = getRemoteGateway()
  if (!cfg) {
    // No gateway reachable — return empty history so the UI can still render.
    return NextResponse.json({ ok: true, source: "none", messages: [] })
  }
  try {
    const result = await gatewayToolInvoke(cfg.url, cfg.token, "sessions_history", { sessionKey: key, limit }, 10_000)
    return NextResponse.json({ ok: true, source: "legacy", result, messages: [] })
  } catch (err) {
    return NextResponse.json({ ok: false, messages: [], ...errorPayload(err) }, { status: 502 })
  }
}
