import { NextResponse } from "next/server"
import { getRemoteGateway } from "../../lib/openclaw-remote"
import { getWsClient } from "../../lib/openclaw-ws"
import { getPendingApprovals, deletePendingApproval, wireApprovalStream } from "../../lib/openclaw-approval-queue"

/**
 *   GET              → list currently pending approval requests
 *   POST {requestId, decision: "approved" | "rejected"} → respond
 *
 * The SSE aggregator route also consumes `approval.request` events; this
 * REST endpoint remains as a polling fallback and for the respond action.
 */

export async function GET() {
  wireApprovalStream()
  return NextResponse.json({ ok: true, pending: getPendingApprovals() })
}

export async function POST(req: Request) {
  wireApprovalStream()

  let body: { requestId?: string; decision?: "approved" | "rejected" }
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }
  if (!body.requestId || !body.decision) {
    return NextResponse.json({ ok: false, error: "requestId and decision required" }, { status: 400 })
  }

  const cfg = getRemoteGateway()
  if (!cfg || cfg.mode !== "ws") {
    return NextResponse.json({ ok: false, error: "Remote WS gateway not configured" }, { status: 400 })
  }

  try {
    const client = getWsClient({
      url: cfg.url,
      token: cfg.token,
      role: cfg.role,
      scopes: cfg.scopes,
      clientMode: cfg.clientMode,
    })
    await client.request("approval.respond", {
      requestId: body.requestId,
      decision: body.decision,
    })
    deletePendingApproval(body.requestId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 502 }
    )
  }
}
