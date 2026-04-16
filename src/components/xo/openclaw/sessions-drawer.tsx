"use client"

import { useState } from "react"
import Link from "next/link"
import { HistoryIcon, PlusIcon, Trash2Icon, MessageSquareIcon, UsersIcon } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useSessions } from "@/hooks/openclaw/use-sessions"
import { cn } from "@/lib/utils"

function formatTime(ms: number | undefined): string {
  if (!ms) return ""
  const diff = Date.now() - ms
  if (diff < 60_000) return "just now"
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`
  return `${Math.floor(diff / 86_400_000)}d`
}

export function SessionsDrawer({ agentId }: { agentId?: string }) {
  const { sessions, refresh, createChat, createCowork, deleteSession } = useSessions()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const create = async (kind: "chat" | "cowork") => {
    setCreating(true)
    setError(null)
    try {
      await (kind === "chat" ? createChat() : createCowork())
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setCreating(false)
    }
  }

  const removeSession = async (key: string) => {
    setError(null)
    try {
      await deleteSession(key)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <Sheet open={open} onOpenChange={(v) => { setOpen(v); if (v) refresh() }}>
      <SheetTrigger
        aria-label="Sessions"
        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
      >
        <HistoryIcon className="size-4" />
      </SheetTrigger>
      <SheetContent side="right" className="flex w-80 flex-col gap-3 p-0">
        <SheetHeader className="border-b p-4">
          <SheetTitle>Sessions</SheetTitle>
          <SheetDescription>Gateway-backed chat and cowork sessions.</SheetDescription>
        </SheetHeader>

        <div className="flex gap-2 px-4">
          <Button size="sm" onClick={() => create("chat")} disabled={creating} className="flex-1 gap-1">
            <PlusIcon className="size-3.5" />
            New chat
          </Button>
          <Button size="sm" variant="outline" onClick={() => create("cowork")} disabled={creating} className="flex-1 gap-1">
            <PlusIcon className="size-3.5" />
            Cowork
          </Button>
        </div>
        {error && (
          <div className="mx-4 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </div>
        )}

        <ScrollArea className="flex-1 px-2">
          <div className="space-y-1 px-2 pb-4">
            {sessions.length === 0 && (
              <div className="px-1 py-6 text-center text-xs text-muted-foreground">No sessions yet.</div>
            )}
            {sessions.map((s) => {
              const href = agentId
                ? `/agent/${agentId}/chat?session=${encodeURIComponent(s.key)}`
                : `/agent/aria/chat?session=${encodeURIComponent(s.key)}`
              const Icon = s.kind === "cowork" ? UsersIcon : MessageSquareIcon
              return (
                <div
                  key={s.key}
                  className={cn(
                    "group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50"
                  )}
                >
                  <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                  <Link href={href} className="min-w-0 flex-1 text-xs" onClick={() => setOpen(false)}>
                    <div className="truncate text-foreground">
                      {s.title?.trim() || s.key}
                    </div>
                    <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      {s.model && <span className="truncate">{s.model}</span>}
                      {s.updatedMs && <span>· {formatTime(s.updatedMs)}</span>}
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeSession(s.key)}
                    className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-destructive group-hover:opacity-100"
                    aria-label="Delete session"
                  >
                    <Trash2Icon className="size-3" />
                  </button>
                </div>
              )
            })}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  )
}
