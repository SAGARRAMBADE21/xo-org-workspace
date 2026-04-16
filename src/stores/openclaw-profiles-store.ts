"use client"

import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { GatewayProfile } from "@/types/openclaw"

interface ProfilesStoreState {
  profiles: GatewayProfile[]
  activeProfileId: string | null
  setProfiles: (profiles: GatewayProfile[]) => void
  setActiveProfileId: (id: string | null) => void
  upsertProfile: (profile: GatewayProfile) => void
  removeProfile: (id: string) => void
}

export const useProfilesStore = create<ProfilesStoreState>()(
  persist(
    (set, get) => ({
      profiles: [],
      activeProfileId: null,
      setProfiles: (profiles) => set({ profiles }),
      setActiveProfileId: (id) => set({ activeProfileId: id }),
      upsertProfile: (profile) => {
        const existing = get().profiles.findIndex((p) => p.id === profile.id)
        if (existing >= 0) {
          const next = [...get().profiles]
          next[existing] = profile
          set({ profiles: next })
        } else {
          set({ profiles: [...get().profiles, profile] })
        }
      },
      removeProfile: (id) => {
        set({
          profiles: get().profiles.filter((p) => p.id !== id),
          activeProfileId: get().activeProfileId === id ? null : get().activeProfileId,
        })
      },
    }),
    { name: "xo-org-openclaw-profiles" }
  )
)
