import { NextResponse } from "next/server"
import { listAgents } from "../../lib/openclaw-store"
import { gatewayToolInvoke } from "../../lib/openclaw-gateway"
import { getRemoteGateway } from "../../lib/openclaw-remote"
import { errorPayload, resolveWsClient } from "../../lib/openclaw-resolve"

/**
 * GET  /api/openclaw/sessions            — list sessions (v3 + legacy fallback)
 * POST /api/openclaw/sessions            — create a session: { kind: "chat" | "cowork", agentId? }
 */

const DEFAULT_GATEWAY_URL = process.env.OPENCLAW_GATEWAY_URL || ""
const DEFAULT_GATEWAY_TOKEN = process.env.OPENCLAW_GATEWAY_TOKEN || ""

export async function GET(req: Request) {
  const url = new URL(req.url)
  const agentId = url.searchParams.get("agentId") ?? undefined

  // Prefer v3 listSessions when we can resolve a ws client.
  const resolved = resolveWsClient(agentId)
  if ("client" in resolved) {
    try {
      const sessions = await resolved.client.listSessions(Number(url.searchParams.get("limit")) || 100)
      return NextResponse.json({ ok: true, source: "v3", sessions, count: sessions.length })
    } catch (err) {
      return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
    }
  }

  // Legacy fallback: aggregate `sessions_list` over every gateway we know of.
  try {
    const gateways = new Map<string, string>()
    if (DEFAULT_GATEWAY_URL) gateways.set(DEFAULT_GATEWAY_URL, DEFAULT_GATEWAY_TOKEN)
    const remote = getRemoteGateway()
    if (remote && !gateways.has(remote.url)) gateways.set(remote.url, remote.token)
    for (const agent of listAgents()) {
      if (agent.url && !gateways.has(agent.url)) gateways.set(agent.url, agent.webhookAuthHeader)
    }
    if (gateways.size === 0) return NextResponse.json({ ok: true, sessions: [], count: 0 })

    const results = await Promise.allSettled(
      Array.from(gateways.entries()).map(async ([u, t]) => {
        try {
          const r = (await gatewayToolInvoke(u, t, "sessions_list", {}, 5000)) as {
            details?: { sessions: unknown[] }
          }
          return r?.details?.sessions ?? []
        } catch {
          return []
        }
      })
    )
    const all: unknown[] = []
    for (const r of results) if (r.status === "fulfilled") all.push(...r.value)
    return NextResponse.json({ ok: true, source: "legacy", sessions: all, count: all.length })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}

export async function POST(req: Request) {
  let body: { kind?: "chat" | "cowork"; agentId?: string }
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }
  const kind = body.kind ?? "chat"

  const resolved = resolveWsClient(body.agentId)
  if ("error" in resolved) return NextResponse.json({ ok: false, error: resolved.error }, { status: resolved.status })

  try {
    const key = kind === "cowork"
      ? await resolved.client.createCoworkSession()
      : await resolved.client.createChatSession()
    return NextResponse.json({ ok: true, sessionKey: key, kind })
  } catch (err) {
    return NextResponse.json({ ok: false, ...errorPayload(err) }, { status: 502 })
  }
}
