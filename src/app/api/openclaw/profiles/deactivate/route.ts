import { NextResponse } from "next/server"
import { setActiveProfile } from "../../../lib/openclaw-profiles-store"

export async function POST() {
  setActiveProfile(null)
  return NextResponse.json({ ok: true })
}
