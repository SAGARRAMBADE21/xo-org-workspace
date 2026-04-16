"use client"

import { useCallback, useEffect } from "react"
import { useProfilesStore } from "@/stores/openclaw-profiles-store"
import type { GatewayProfile } from "@/types/openclaw"

export function useProfiles() {
  const profiles = useProfilesStore((s) => s.profiles)
  const activeProfileId = useProfilesStore((s) => s.activeProfileId)
  const setProfiles = useProfilesStore((s) => s.setProfiles)
  const setActiveProfileIdLocal = useProfilesStore((s) => s.setActiveProfileId)
  const upsert = useProfilesStore((s) => s.upsertProfile)
  const remove = useProfilesStore((s) => s.removeProfile)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/openclaw/profiles", { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; profiles?: GatewayProfile[]; activeProfileId?: string | null }
      if (data.ok) {
        setProfiles(data.profiles ?? [])
        setActiveProfileIdLocal(data.activeProfileId ?? null)
      }
    } catch { /* transient */ }
  }, [setProfiles, setActiveProfileIdLocal])

  useEffect(() => { refresh() }, [refresh])

  const createProfile = useCallback(
    async (partial: Omit<GatewayProfile, "id" | "createdAt">) => {
      const res = await fetch("/api/openclaw/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(partial),
      })
      const data = await res.json()
      if (data.ok && data.profile) {
        upsert(data.profile as GatewayProfile)
        return data.profile as GatewayProfile
      }
      throw new Error(data.error ?? "Failed to create profile")
    },
    [upsert]
  )

  const updateProfile = useCallback(
    async (id: string, updates: Partial<GatewayProfile>) => {
      const res = await fetch(`/api/openclaw/profiles/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      })
      const data = await res.json()
      if (data.ok && data.profile) {
        upsert(data.profile as GatewayProfile)
        return data.profile as GatewayProfile
      }
      throw new Error(data.error ?? "Failed to update profile")
    },
    [upsert]
  )

  const deleteProfile = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/openclaw/profiles/${id}`, { method: "DELETE" })
      const data = await res.json()
      if (data.ok) {
        remove(id)
        return true
      }
      throw new Error(data.error ?? "Failed to delete profile")
    },
    [remove]
  )

  const activateProfile = useCallback(
    async (id: string | null) => {
      const url = id ? `/api/openclaw/profiles/${id}/activate` : "/api/openclaw/profiles/deactivate"
      const res = await fetch(url, { method: "POST" })
      const data = await res.json()
      if (data.ok) {
        setActiveProfileIdLocal(id)
        return true
      }
      throw new Error(data.error ?? "Failed to activate profile")
    },
    [setActiveProfileIdLocal]
  )

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null

  return {
    profiles,
    activeProfileId,
    activeProfile,
    refresh,
    createProfile,
    updateProfile,
    deleteProfile,
    activateProfile,
  }
}
