import { NextResponse } from "next/server"
import { errorPayload, resolveWsClient } from "../../../lib/openclaw-resolve"

async function clientFromRequest(req: Request) {
  const url = new URL(req.url)
  const agentId = url.searchParams.get("agentId") ?? undefined
  return resolveWsClient(agentId)
}

export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params
  const r = await clientFromRequest(req)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    const resolved = await r.client.resolveSessionKey(key)
    const model = await r.client.getSessionModel(resolved)
    return NextResponse.json({ ok: true, sessionKey: resolved, model })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params
  let body: { model?: string | null; title?: string | null; agentId?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }
  const r = resolveWsClient(body.agentId)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    await r.client.patchSession(key, { model: body.model, title: body.title })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params
  const r = await clientFromRequest(req)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    await r.client.deleteSession(key)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}
