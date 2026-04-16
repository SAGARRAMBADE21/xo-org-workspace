import { NextResponse } from "next/server"
import { errorPayload, resolveWsClient } from "../../../lib/openclaw-resolve"
import type { GatewayUpdateCronJobInput } from "@/types/openclaw"

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  let body: Partial<GatewayUpdateCronJobInput> & { agentId?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }
  const r = resolveWsClient(body.agentId)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    await r.client.updateCronJob({ ...body, id } as GatewayUpdateCronJobInput)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params
  const url = new URL(req.url)
  const agentId = url.searchParams.get("agentId") ?? undefined
  const r = resolveWsClient(agentId)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    await r.client.deleteCronJob(id)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}
