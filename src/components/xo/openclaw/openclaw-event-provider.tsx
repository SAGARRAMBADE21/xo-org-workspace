"use client"

import { useEffect } from "react"
import { useConnectionStore } from "@/stores/openclaw-connection-store"
import { useApprovalStore } from "@/stores/openclaw-approval-store"
import { useChatStore } from "@/stores/openclaw-chat-store"
import type { ApprovalRequest, ConnectionInfo, TokenUsage } from "@/types/openclaw"

/**
 * Opens a single EventSource on mount to receive push notifications from
 * the remote gateway (connection transitions, new approval requests, token
 * usage updates). Falls back silently if SSE is unavailable — polling
 * hooks still work.
 */
export function OpenClawEventProvider() {
  const hydrate = useConnectionStore((s) => s.hydrate)
  const addRequest = useApprovalStore((s) => s.addRequest)
  const setTokenUsage = useChatStore((s) => s.setTokenUsage)

  useEffect(() => {
    if (typeof window === "undefined" || typeof EventSource === "undefined") return

    const es = new EventSource("/api/openclaw/events")

    es.addEventListener("connection", (ev) => {
      try {
        const info = JSON.parse((ev as MessageEvent).data) as ConnectionInfo
        hydrate(info)
      } catch { /* ignore */ }
    })

    es.addEventListener("approval.request", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as ApprovalRequest
        addRequest(data)
      } catch { /* ignore */ }
    })

    es.addEventListener("token.usage", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { usage?: TokenUsage }
        if (data.usage) setTokenUsage(data.usage)
      } catch { /* ignore */ }
    })

    es.onerror = () => {
      // Keep the default reconnect behaviour; EventSource auto-retries.
    }

    return () => es.close()
  }, [hydrate, addRequest, setTokenUsage])

  return null
}
