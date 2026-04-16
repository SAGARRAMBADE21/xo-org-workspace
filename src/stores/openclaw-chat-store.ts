"use client"

import { create } from "zustand"
import type { ActivityInfo, ChatMessage, TokenUsage } from "@/types/openclaw"

interface ChatStoreState {
  messages: ChatMessage[]
  streamingContent: string
  streamingActivities: ActivityInfo[]
  isStreaming: boolean
  tokenUsage: TokenUsage | null

  addMessage: (message: ChatMessage) => void
  appendDelta: (content: string) => void
  setStreamingContent: (content: string) => void
  addActivity: (activity: ActivityInfo) => void
  finalizeDelta: () => void
  setTokenUsage: (usage: TokenUsage | null) => void
  setStreaming: (streaming: boolean) => void
  clear: () => void
}

export const useChatStore = create<ChatStoreState>((set, get) => ({
  messages: [],
  streamingContent: "",
  streamingActivities: [],
  isStreaming: false,
  tokenUsage: null,

  addMessage: (message) => set({ messages: [...get().messages, message] }),

  appendDelta: (content) =>
    set({
      streamingContent: get().streamingContent + content,
      isStreaming: true,
    }),

  setStreamingContent: (content) =>
    set({
      streamingContent: content,
      isStreaming: true,
    }),

  addActivity: (activity) =>
    set({ streamingActivities: [...get().streamingActivities, activity] }),

  finalizeDelta: () => {
    const { streamingContent, streamingActivities, messages, tokenUsage } = get()
    if (!streamingContent && streamingActivities.length === 0) {
      set({ isStreaming: false })
      return
    }
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "agent",
      content: streamingContent,
      timestamp: Date.now(),
      activity: streamingActivities.length > 0 ? streamingActivities : undefined,
      usage: tokenUsage ?? undefined,
    }
    set({
      messages: [...messages, msg],
      streamingContent: "",
      streamingActivities: [],
      isStreaming: false,
    })
  },

  setTokenUsage: (usage) => set({ tokenUsage: usage }),
  setStreaming: (streaming) => set({ isStreaming: streaming }),
  clear: () =>
    set({
      messages: [],
      streamingContent: "",
      streamingActivities: [],
      isStreaming: false,
      tokenUsage: null,
    }),
}))
