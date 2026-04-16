"use client"

import { useState } from "react"
import { BrainIcon, WrenchIcon, CheckCircle2Icon, ChevronDownIcon, ChevronRightIcon } from "lucide-react"
import { useChatStore } from "@/stores/openclaw-chat-store"
import type { ActivityInfo } from "@/types/openclaw"
import { cn } from "@/lib/utils"

function ActivityRow({ activity }: { activity: ActivityInfo }) {
  const Icon =
    activity.kind === "thought" ? BrainIcon :
    activity.kind === "tool_result" ? CheckCircle2Icon :
    WrenchIcon
  const colorClass =
    activity.kind === "thought" ? "text-muted-foreground" :
    activity.kind === "tool_result" ? "text-primary/70" :
    "text-blue-400"

  return (
    <div className="flex items-start gap-2 px-2 py-1 text-xs">
      <Icon className={cn("size-3 mt-0.5 shrink-0", colorClass)} />
      <div className="min-w-0 flex-1">
        {activity.toolName && (
          <span className="font-medium text-foreground/80 mr-1">{activity.toolName}</span>
        )}
        <span className="text-muted-foreground">{activity.content}</span>
      </div>
    </div>
  )
}

export function AgentActivity({ activities: externalActivities }: { activities?: ActivityInfo[] }) {
  const storeActivities = useChatStore((s) => s.streamingActivities)
  const activities = externalActivities ?? storeActivities
  const [expanded, setExpanded] = useState(true)

  if (!activities.length) return null

  return (
    <div className="rounded-md border border-border/50 bg-muted/20">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-1.5 px-2 py-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {expanded ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
        <span>{activities.length} activit{activities.length === 1 ? "y" : "ies"}</span>
      </button>
      {expanded && (
        <div className="border-t border-border/40 divide-y divide-border/20">
          {activities.map((a, i) => (
            <ActivityRow key={i} activity={a} />
          ))}
        </div>
      )}
    </div>
  )
}
