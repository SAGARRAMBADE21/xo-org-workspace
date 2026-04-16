import { NextResponse } from "next/server"
import { getProfile, setActiveProfile } from "../../../../lib/openclaw-profiles-store"

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const { id } = await ctx.params
  if (!getProfile(id)) return NextResponse.json({ ok: false, error: "Not found" }, { status: 404 })
  setActiveProfile(id)
  return NextResponse.json({ ok: true })
}
