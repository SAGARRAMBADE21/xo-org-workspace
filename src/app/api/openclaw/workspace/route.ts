import { NextResponse } from "next/server"
import { getRemoteGateway } from "../../lib/openclaw-remote"
import { getWsClient } from "../../lib/openclaw-ws"

/**
 * Proxy for OpenClaw Gateway v3 workspace RPC methods.
 *
 *   GET  ?action=list&path=...
 *   GET  ?action=read&path=...
 *   GET  ?action=stat&path=...
 *   POST { action: "write", path, content }
 *   POST { action: "rename", oldPath, newPath }
 *   POST { action: "delete", path }
 *
 * Requires OPENCLAW_REMOTE_URL with OPENCLAW_REMOTE_MODE=ws.
 */

function requireWsGateway() {
  const cfg = getRemoteGateway()
  if (!cfg) return { error: "OPENCLAW_REMOTE_URL not configured" }
  if (cfg.mode !== "ws") return { error: "workspace RPC requires OPENCLAW_REMOTE_MODE=ws" }
  return { cfg }
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const action = url.searchParams.get("action")
  const path = url.searchParams.get("path") ?? ""

  const gw = requireWsGateway()
  if ("error" in gw) return NextResponse.json({ ok: false, error: gw.error }, { status: 400 })

  const client = getWsClient({
    url: gw.cfg.url,
    token: gw.cfg.token,
    role: gw.cfg.role,
    scopes: gw.cfg.scopes,
    clientMode: gw.cfg.clientMode,
  })

  try {
    switch (action) {
      case "list":
        return NextResponse.json({ ok: true, result: await client.request("workspace.list", { path }) })
      case "read":
        return NextResponse.json({ ok: true, result: await client.request("workspace.read", { path }) })
      case "stat":
        return NextResponse.json({ ok: true, result: await client.request("workspace.stat", { path }) })
      default:
        return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 })
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 502 }
    )
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }

  const gw = requireWsGateway()
  if ("error" in gw) return NextResponse.json({ ok: false, error: gw.error }, { status: 400 })

  const client = getWsClient({
    url: gw.cfg.url,
    token: gw.cfg.token,
    role: gw.cfg.role,
    scopes: gw.cfg.scopes,
    clientMode: gw.cfg.clientMode,
  })
  const action = String(body.action ?? "")

  try {
    switch (action) {
      case "write":
        return NextResponse.json({
          ok: true,
          result: await client.request("workspace.write", { path: body.path, content: body.content }),
        })
      case "rename":
        return NextResponse.json({
          ok: true,
          result: await client.request("workspace.rename", { oldPath: body.oldPath, newPath: body.newPath }),
        })
      case "delete":
        return NextResponse.json({
          ok: true,
          result: await client.request("workspace.delete", { path: body.path }),
        })
      default:
        return NextResponse.json({ ok: false, error: "Unknown action" }, { status: 400 })
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 502 }
    )
  }
}
