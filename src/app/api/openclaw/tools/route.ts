import { NextResponse } from "next/server"
import { errorPayload, resolveWsClient } from "../../lib/openclaw-resolve"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const agentId = url.searchParams.get("agentId") ?? undefined
  const r = resolveWsClient(agentId)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    const catalog = await r.client.fetchToolsCatalog()
    return NextResponse.json({ ok: true, catalog })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}
