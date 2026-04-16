"use client"

import { create } from "zustand"
import type { GatewayCronJob } from "@/types/openclaw"

interface CronStoreState {
  jobs: GatewayCronJob[]
  setAll: (jobs: GatewayCronJob[]) => void
  upsert: (job: GatewayCronJob) => void
  remove: (id: string) => void
  clear: () => void
}

export const useCronStore = create<CronStoreState>((set, get) => ({
  jobs: [],
  setAll: (jobs) => set({ jobs }),
  upsert: (job) => {
    const idx = get().jobs.findIndex((j) => j.id === job.id)
    if (idx >= 0) {
      const next = [...get().jobs]
      next[idx] = { ...next[idx], ...job }
      set({ jobs: next })
    } else {
      set({ jobs: [...get().jobs, job] })
    }
  },
  remove: (id) => set({ jobs: get().jobs.filter((j) => j.id !== id) }),
  clear: () => set({ jobs: [] }),
}))
