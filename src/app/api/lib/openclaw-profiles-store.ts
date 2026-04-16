/**
 * Persisted OpenClaw gateway profiles.
 *
 * Mirrors Remote Openclaw's client-side profile store but stored server-side
 * at `.data/openclaw-profiles.json` so profile selection survives browser
 * refreshes and is visible to all sessions of the server.
 */

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

export interface GatewayProfile {
  id: string
  name: string
  url: string
  token: string | null
  mode: "direct" | "gateway_proxy" | "ws"
  role: string
  scopes: string[]
  clientMode: string
  timeoutSec?: number
  createdAt: number
}

interface ProfilesFile {
  profiles: GatewayProfile[]
  activeProfileId: string | null
}

const STORE_PATH = path.join(process.cwd(), ".data", "openclaw-profiles.json")

function load(): ProfilesFile {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf-8")) as ProfilesFile
      if (raw && Array.isArray(raw.profiles)) return raw
    }
  } catch { /* corrupt — start fresh */ }
  return { profiles: [], activeProfileId: null }
}

function save(data: ProfilesFile) {
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true })
    fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2))
  } catch { /* best effort */ }
}

let state = load()

export function listProfiles(): GatewayProfile[] {
  return [...state.profiles]
}

export function getProfile(id: string): GatewayProfile | undefined {
  return state.profiles.find((p) => p.id === id)
}

export function getActiveProfile(): GatewayProfile | null {
  if (!state.activeProfileId) return null
  return state.profiles.find((p) => p.id === state.activeProfileId) ?? null
}

export function setActiveProfile(id: string | null): void {
  if (id && !state.profiles.some((p) => p.id === id)) return
  state = { ...state, activeProfileId: id }
  save(state)
}

export function addProfile(
  partial: Omit<GatewayProfile, "id" | "createdAt">
): GatewayProfile {
  const profile: GatewayProfile = {
    id: crypto.randomUUID(),
    createdAt: Date.now(),
    ...partial,
  }
  state = { ...state, profiles: [...state.profiles, profile] }
  save(state)
  return profile
}

export function updateProfile(id: string, updates: Partial<GatewayProfile>): GatewayProfile | undefined {
  const idx = state.profiles.findIndex((p) => p.id === id)
  if (idx < 0) return undefined
  const next = { ...state.profiles[idx], ...updates, id, createdAt: state.profiles[idx].createdAt }
  state = {
    ...state,
    profiles: state.profiles.map((p, i) => (i === idx ? next : p)),
  }
  save(state)
  return next
}

export function removeProfile(id: string): boolean {
  const before = state.profiles.length
  state = {
    profiles: state.profiles.filter((p) => p.id !== id),
    activeProfileId: state.activeProfileId === id ? null : state.activeProfileId,
  }
  if (state.profiles.length === before) return false
  save(state)
  return true
}
