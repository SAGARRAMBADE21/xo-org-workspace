"use client"

import { create } from "zustand"
import type { ApprovalRequest } from "@/types/openclaw"

interface ApprovalStoreState {
  pending: ApprovalRequest[]
  addRequest: (request: ApprovalRequest) => void
  removeRequest: (id: string) => void
  setAll: (requests: ApprovalRequest[]) => void
  clear: () => void
}

export const useApprovalStore = create<ApprovalStoreState>((set, get) => ({
  pending: [],
  addRequest: (request) => {
    if (get().pending.some((r) => r.id === request.id)) return
    set({ pending: [...get().pending, request] })
  },
  removeRequest: (id) => set({ pending: get().pending.filter((r) => r.id !== id) }),
  setAll: (requests) => set({ pending: requests }),
  clear: () => set({ pending: [] }),
}))
