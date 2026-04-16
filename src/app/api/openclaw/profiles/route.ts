import { NextResponse } from "next/server"
import {
  addProfile,
  listProfiles,
  type GatewayProfile,
} from "../../lib/openclaw-profiles-store"
import { getActiveProfile } from "../../lib/openclaw-profiles-store"

export async function GET() {
  return NextResponse.json({
    ok: true,
    profiles: listProfiles(),
    activeProfileId: getActiveProfile()?.id ?? null,
  })
}

export async function POST(req: Request) {
  let body: Partial<GatewayProfile>
  try { body = await req.json() } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }
  if (!body.name || !body.url) {
    return NextResponse.json({ ok: false, error: "name and url required" }, { status: 400 })
  }
  const profile = addProfile({
    name: body.name,
    url: body.url,
    token: body.token ?? null,
    mode: (body.mode as GatewayProfile["mode"]) ?? "ws",
    role: body.role ?? "operator",
    scopes: Array.isArray(body.scopes) ? body.scopes : ["operator.read", "operator.write"],
    clientMode: body.clientMode ?? "ui",
    timeoutSec: typeof body.timeoutSec === "number" ? body.timeoutSec : 30,
  })
  return NextResponse.json({ ok: true, profile })
}
