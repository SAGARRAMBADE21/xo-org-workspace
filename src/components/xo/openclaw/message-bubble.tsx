"use client"

import { UserIcon, BotIcon } from "lucide-react"
import { AgentActivity } from "@/components/xo/openclaw/agent-activity"
import type { ChatMessage } from "@/types/openclaw"
import { cn } from "@/lib/utils"

/**
 * Message bubble — port of Remote Openclaw's `message-bubble.tsx` using
 * xo-org's shadcn tokens. Renders text with `whitespace-pre-wrap` for
 * both roles; if you later install `react-markdown`, swap the agent
 * branch for a markdown-aware renderer.
 */
export function MessageBubble({
  message,
  isStreaming,
}: {
  message: ChatMessage
  isStreaming?: boolean
}) {
  const isUser = message.role === "user"

  return (
    <div className={cn("flex gap-3", isUser && "flex-row-reverse")}>
      <div
        className={cn(
          "flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center",
          isUser
            ? "bg-primary"
            : "bg-muted border border-border"
        )}
      >
        {isUser ? (
          <UserIcon className="size-3.5 text-primary-foreground" />
        ) : (
          <BotIcon className="size-3.5 text-muted-foreground" />
        )}
      </div>

      <div className={cn("flex-1 min-w-0", isUser && "text-right")}>
        <div
          className={cn(
            "inline-block text-left rounded-lg px-3.5 py-2.5 text-sm leading-relaxed max-w-full",
            isUser
              ? "bg-primary text-primary-foreground rounded-tr-sm"
              : "bg-muted text-foreground rounded-tl-sm border border-border"
          )}
        >
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
          {isStreaming && (
            <span className="inline-block w-1.5 h-4 bg-primary animate-pulse ml-0.5 align-text-bottom rounded-sm" />
          )}
        </div>

        {message.activity && message.activity.length > 0 && (
          <AgentActivity activities={message.activity} />
        )}

        <p className="text-[10px] text-muted-foreground mt-1 px-1">
          {new Date(message.timestamp).toLocaleTimeString()}
        </p>
      </div>
    </div>
  )
}
