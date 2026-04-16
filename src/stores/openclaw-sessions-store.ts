"use client"

import { create } from "zustand"
import type { GatewaySessionSummary } from "@/types/openclaw"

interface SessionsStoreState {
  sessions: GatewaySessionSummary[]
  activeSessionKey: string | null
  setAll: (sessions: GatewaySessionSummary[]) => void
  upsert: (session: GatewaySessionSummary) => void
  remove: (key: string) => void
  setActive: (key: string | null) => void
  clear: () => void
}

export const useSessionsStore = create<SessionsStoreState>((set, get) => ({
  sessions: [],
  activeSessionKey: null,
  setAll: (sessions) => set({ sessions }),
  upsert: (session) => {
    const idx = get().sessions.findIndex((s) => s.key === session.key)
    if (idx >= 0) {
      const next = [...get().sessions]
      next[idx] = { ...next[idx], ...session }
      set({ sessions: next })
    } else {
      set({ sessions: [session, ...get().sessions] })
    }
  },
  remove: (key) =>
    set({
      sessions: get().sessions.filter((s) => s.key !== key),
      activeSessionKey: get().activeSessionKey === key ? null : get().activeSessionKey,
    }),
  setActive: (key) => set({ activeSessionKey: key }),
  clear: () => set({ sessions: [], activeSessionKey: null }),
}))
