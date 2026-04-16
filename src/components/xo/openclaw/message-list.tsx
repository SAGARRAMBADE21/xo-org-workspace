"use client"

import { useEffect, useRef } from "react"
import { BotIcon } from "lucide-react"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useChat } from "@/hooks/openclaw/use-chat"
import { MessageBubble } from "@/components/xo/openclaw/message-bubble"
import { StreamingIndicator } from "@/components/xo/openclaw/streaming-indicator"

export function MessageList() {
  const { messages, streamingContent, streamingActivities, isStreaming } = useChat()
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, streamingContent])

  if (messages.length === 0 && !isStreaming) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <BotIcon className="mx-auto mb-3 size-10 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">Send a message to start a conversation</p>
          <p className="text-xs text-muted-foreground/70 mt-1">Your agent will respond in real-time</p>
        </div>
      </div>
    )
  }

  return (
    <ScrollArea className="flex-1 px-4 py-3">
      <div className="space-y-3 max-w-3xl mx-auto">
        {messages.map((msg) => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        {isStreaming && streamingContent !== "" && (
          <MessageBubble
            message={{
              id: "streaming",
              role: "agent",
              content: streamingContent,
              timestamp: Date.now(),
              activity: streamingActivities.length > 0 ? streamingActivities : undefined,
            }}
            isStreaming
          />
        )}
        {isStreaming && streamingContent === "" && <StreamingIndicator />}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  )
}
