"use client"

import { useCallback, useEffect, useState } from "react"
import type { GatewayChatMessage } from "@/types/openclaw"

export function useHistory(sessionKey: string | null, limit = 100, agentId?: string) {
  const [messages, setMessages] = useState<GatewayChatMessage[]>([])
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    if (!sessionKey) { setMessages([]); return }
    setLoading(true)
    try {
      const qs = new URLSearchParams({ limit: String(limit) })
      if (agentId) qs.set("agentId", agentId)
      const res = await fetch(
        `/api/openclaw/sessions/${encodeURIComponent(sessionKey)}/history?${qs.toString()}`,
        { cache: "no-store" }
      )
      if (!res.ok) { setMessages([]); return }
      const data = (await res.json()) as { ok: boolean; messages?: GatewayChatMessage[] }
      if (data.ok && data.messages) setMessages(data.messages)
      else setMessages([])
    } catch { /* transient */ } finally {
      setLoading(false)
    }
  }, [sessionKey, limit, agentId])

  useEffect(() => { refresh() }, [refresh])

  return { messages, loading, refresh }
}
