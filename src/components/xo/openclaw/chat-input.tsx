"use client"

import { useState, useRef, useCallback } from "react"
import { SendIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useChat } from "@/hooks/openclaw/use-chat"
import { cn } from "@/lib/utils"

/**
 * Minimal Remote-Openclaw-style chat input.
 *
 * Ports `chat-input1.tsx` verbatim to xo-org's shadcn primitives. Use
 * when you want to drive a chat entirely through `useChat()` /
 * `chatService.send()` instead of the assistant-ui composer.
 */
export function ChatInput({
  disabled,
  placeholder,
  className,
}: {
  disabled?: boolean
  placeholder?: string
  className?: string
}) {
  const [value, setValue] = useState("")
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { sendMessage, isStreaming } = useChat()

  const handleSend = useCallback(async () => {
    if (!value.trim() || isStreaming) return
    const msg = value
    setValue("")
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto"
    }
    await sendMessage(msg)
  }, [value, isStreaming, sendMessage])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(e.target.value)
    const ta = e.target
    ta.style.height = "auto"
    ta.style.height = Math.min(ta.scrollHeight, 200) + "px"
  }

  const effectivePlaceholder = placeholder ??
    (disabled ? "Connect to an agent to start chatting..." : "Send a message... (Enter to send, Shift+Enter for new line)")

  return (
    <div className={cn("flex items-end gap-2 p-3", className)}>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleInput}
        onKeyDown={handleKeyDown}
        placeholder={effectivePlaceholder}
        disabled={disabled || isStreaming}
        rows={1}
        className={cn(
          "flex-1 resize-none rounded-lg border border-border bg-background",
          "px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground",
          "focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary",
          "disabled:opacity-50 transition-colors"
        )}
      />
      <Button
        size="icon"
        onClick={handleSend}
        disabled={disabled || isStreaming || !value.trim()}
        className="flex-shrink-0"
        aria-label="Send"
      >
        <SendIcon className="size-4" />
      </Button>
    </div>
  )
}
