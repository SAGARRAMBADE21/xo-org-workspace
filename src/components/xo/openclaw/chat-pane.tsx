"use client"

import { MessageSquareIcon } from "lucide-react"
import { MessageList } from "@/components/xo/openclaw/message-list"
import { ChatInput } from "@/components/xo/openclaw/chat-input"
import { TokenUsageBar } from "@/components/xo/openclaw/token-usage-bar"
import { ApprovalBanner } from "@/components/xo/openclaw/approval-banner"
import { useConnectionStore } from "@/stores/openclaw-connection-store"

/**
 * Remote-Openclaw-style chat pane. Self-contained: header, approval
 * banner, message list, token usage, input. Drop it in where a full chat
 * surface is wanted — it drives everything through `useChat()` /
 * `useConnectionStore`, no assistant-ui runtime required.
 */
export function ChatPane({ title = "Chat" }: { title?: string }) {
  const isConnected = useConnectionStore((s) => s.state === "connected")

  return (
    <div className="flex flex-col h-full bg-background">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b">
        <MessageSquareIcon className="size-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold text-foreground/80 uppercase tracking-wider">
          {title}
        </span>
      </div>

      <div className="px-4 pt-2">
        <ApprovalBanner />
      </div>

      <MessageList />

      <div className="border-t">
        <div className="flex items-center justify-end px-4 pt-2">
          <TokenUsageBar />
        </div>
        <ChatInput
          disabled={false}
          placeholder={isConnected ? undefined : "Connecting to gateway… you can still type."}
        />
      </div>
    </div>
  )
}
