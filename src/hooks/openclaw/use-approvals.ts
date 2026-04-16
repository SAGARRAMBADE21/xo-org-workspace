"use client"

import { useCallback } from "react"
import { useApprovalStore } from "@/stores/openclaw-approval-store"
import { useConnectionStore } from "@/stores/openclaw-connection-store"

export type { ApprovalRequest } from "@/types/openclaw"

export function useApprovals() {
  const pending = useApprovalStore((s) => s.pending)
  const approvalService = useConnectionStore((s) => s.services?.approval)

  const approve = useCallback(
    async (requestId: string) => {
      if (!approvalService) return
      try {
        await approvalService.approve(requestId)
        useApprovalStore.getState().removeRequest(requestId)
      } catch (err) {
        console.error("Failed to approve:", err)
      }
    },
    [approvalService]
  )

  const reject = useCallback(
    async (requestId: string) => {
      if (!approvalService) return
      try {
        await approvalService.reject(requestId)
        useApprovalStore.getState().removeRequest(requestId)
      } catch (err) {
        console.error("Failed to reject:", err)
      }
    },
    [approvalService]
  )

  // Kept for compat with the REST-based callers (SessionsDrawer / pages).
  // The browser-direct flow pushes events into the store via the ApprovalService.
  const refresh = useCallback(async () => { /* no-op */ }, [])

  return { pending, approve, reject, refresh }
}
