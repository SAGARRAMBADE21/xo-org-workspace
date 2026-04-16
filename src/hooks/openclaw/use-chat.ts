"use client"

import { useCallback } from "react"
import { useChatStore } from "@/stores/openclaw-chat-store"
import { useConnectionStore } from "@/stores/openclaw-connection-store"
import { useProfilesStore } from "@/stores/openclaw-profiles-store"
import { useGateway } from "@/hooks/openclaw/use-gateway"
import type { ChatMessage } from "@/types/openclaw"

export type { ChatMessage, ActivityInfo as ChatActivity, TokenUsage } from "@/types/openclaw"

export function useChat() {
  const messages = useChatStore((s) => s.messages)
  const streamingContent = useChatStore((s) => s.streamingContent)
  const streamingActivities = useChatStore((s) => s.streamingActivities)
  const isStreaming = useChatStore((s) => s.isStreaming)
  const tokenUsage = useChatStore((s) => s.tokenUsage)
  const chatService = useConnectionStore((s) => s.services?.chat)
  const isConnected = useConnectionStore((s) => s.state === "connected")
  const { connect, connectWithProfile } = useGateway()
  const activeProfileId = useProfilesStore((s) => s.activeProfileId)
  const profiles = useProfilesStore((s) => s.profiles)

  const sendMessage = useCallback(
    async (content: string) => {
      const text = content.trim()
      if (!text) return

      // ALWAYS push the user message onto the store first so the bubble
      // shows up regardless of connection state. Previously a null
      // chatService caused silent early-return and the user's typed text
      // just disappeared.
      const userMessage: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text,
        timestamp: Date.now(),
      }
      useChatStore.getState().addMessage(userMessage)

      // If we're not connected yet, kick off the browser-direct handshake
      // and then send. The auto-connect flow normally runs on page mount
      // but profiles can go stale / first-mount can race a send.
      let effectiveService = chatService ?? undefined
      let wsAgentId: string | undefined
      if (!effectiveService) {
        useChatStore.getState().setStreaming(true)
        try {
          const active = activeProfileId ? profiles.find((p) => p.id === activeProfileId) : undefined
          if (active && active.mode === "ws") {
            await connect(active.id)
          } else {
            const res = await fetch("/api/openclaw/agents/ws-candidates", { cache: "no-store" })
            const data = (await res.json()) as { ok: boolean; agents?: Array<{ agentId?: string; url: string; token: string | null; name: string }> }
            const cand = data.ok ? data.agents?.[0] : undefined
            if (cand) {
              wsAgentId = cand.agentId
              await connectWithProfile({
                id: null,
                name: cand.name,
                url: cand.url,
                token: cand.token,
                role: "operator",
                scopes: ["operator.read", "operator.write"],
                clientMode: "ui",
              })
            }
          }
          effectiveService = useConnectionStore.getState().services?.chat
        } catch { /* surfaced below */ }
      }

      // ── Fallback: POST to /api/openclaw/chat when browser WS fails ──
      // The server-side route has multiple transport fallbacks (server WS,
      // HTTP webhook, remote gateway) that the browser-direct path lacks.
      if (!effectiveService) {
        try {
          // Resolve an agentId: prefer the WS candidate we just discovered,
          // then fall back to any registered agent (not just WS-capable ones)
          // because the server-side chat route handles HTTP webhook agents too.
          let agentId = wsAgentId
          if (!agentId) {
            try {
              const res = await fetch("/api/openclaw/agents/status", { cache: "no-store" })
              const data = (await res.json()) as { ok: boolean; data?: { agents?: Array<{ agentId?: string }> } }
              agentId = data.ok ? data.data?.agents?.[0]?.agentId : undefined
            } catch { /* ignore */ }
          }
          if (!agentId) {
            useChatStore.getState().setStreaming(false)
            useChatStore.getState().addMessage({
              id: crypto.randomUUID(),
              role: "agent",
              content: "No OpenClaw gateway available. Add a profile via the sidebar or register an agent.",
              timestamp: Date.now(),
            })
            return
          }

          const res = await fetch("/api/openclaw/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ agentId, message: text }),
          })
          const data = (await res.json()) as { ok: boolean; data?: { response?: string }; error?: string }
          useChatStore.getState().setStreaming(false)
          useChatStore.getState().addMessage({
            id: crypto.randomUUID(),
            role: "agent",
            content: data.ok
              ? (data.data?.response ?? "Agent accepted the message.")
              : (data.error ?? "Failed to reach the agent."),
            timestamp: Date.now(),
          })
          return
        } catch (err) {
          useChatStore.getState().setStreaming(false)
          useChatStore.getState().addMessage({
            id: crypto.randomUUID(),
            role: "agent",
            content: `Error: ${err instanceof Error ? err.message : "Failed to send message"}`,
            timestamp: Date.now(),
          })
          return
        }
      }

      useChatStore.getState().setStreaming(true)
      try {
        await effectiveService.send(text)
      } catch (err) {
        useChatStore.getState().setStreaming(false)
        useChatStore.getState().addMessage({
          id: crypto.randomUUID(),
          role: "agent",
          content: `Error: ${err instanceof Error ? err.message : "Failed to send message"}`,
          timestamp: Date.now(),
        })
      }
    },
    [chatService, activeProfileId, profiles, connect, connectWithProfile]
  )

  const clearChat = useCallback(() => {
    useChatStore.getState().clear()
  }, [])

  return {
    messages,
    streamingContent,
    streamingActivities,
    isStreaming,
    tokenUsage,
    isConnected,
    sendMessage,
    clearChat,
  }
}
