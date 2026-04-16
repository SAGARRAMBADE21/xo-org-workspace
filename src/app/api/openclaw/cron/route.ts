import { NextResponse } from "next/server"
import { errorPayload, resolveWsClient } from "../../lib/openclaw-resolve"
import type { GatewayCreateCronJobInput } from "@/types/openclaw"

export async function GET(req: Request) {
  const url = new URL(req.url)
  const agentId = url.searchParams.get("agentId") ?? undefined
  const r = resolveWsClient(agentId)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    const jobs = await r.client.listCronJobs()
    return NextResponse.json({ ok: true, jobs })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}

export async function POST(req: Request) {
  let body: GatewayCreateCronJobInput & { agentId?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }
  if (!body.name || !body.schedule || !body.target) {
    return NextResponse.json({ ok: false, error: "name, schedule, target required" }, { status: 400 })
  }
  const r = resolveWsClient(body.agentId)
  if ("error" in r) return NextResponse.json({ ok: false, error: r.error }, { status: r.status })
  try {
    const id = await r.client.createCronJob({
      name: body.name,
      schedule: body.schedule,
      target: body.target,
      state: body.state,
      params: body.params,
    })
    return NextResponse.json({ ok: true, id })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}
