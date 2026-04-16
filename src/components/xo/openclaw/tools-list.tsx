"use client"

import { useState } from "react"
import { PuzzleIcon, WrenchIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useTools } from "@/hooks/openclaw/use-tools"
import type { GatewayToolEntry } from "@/types/openclaw"
import { cn } from "@/lib/utils"

export function ToolsList() {
  const { catalog } = useTools()
  const [expanded, setExpanded] = useState(true)
  const [inspecting, setInspecting] = useState<GatewayToolEntry | null>(null)

  if (!catalog) return null
  const core = catalog.tools.filter((t) => t.source === "core")
  const plugin = catalog.tools.filter((t) => t.source === "plugin")

  const renderGroup = (title: string, tools: GatewayToolEntry[], Icon: typeof PuzzleIcon) => {
    if (tools.length === 0) return null
    return (
      <div>
        <div className="flex items-center gap-1.5 px-1 py-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
          <Icon className="size-3" />
          {title} · {tools.length}
        </div>
        <div className="divide-y divide-border/30 rounded-md border">
          {tools.map((t) => (
            <button
              key={`${t.source}:${t.name}`}
              type="button"
              onClick={() => setInspecting(t)}
              className="flex w-full items-start gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-muted/50"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{t.name}</div>
                {t.description && (
                  <div className="truncate text-[10px] text-muted-foreground">{t.description}</div>
                )}
              </div>
              {t.pluginId && (
                <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">
                  {t.pluginId}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-md border border-border/50 bg-muted/10">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between gap-1.5 px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
      >
        <span className="inline-flex items-center gap-1.5">
          {expanded ? <ChevronDownIcon className="size-3" /> : <ChevronRightIcon className="size-3" />}
          <WrenchIcon className="size-3" />
          Runtime tools · {catalog.tools.length}
        </span>
      </button>
      {expanded && (
        <div className={cn("space-y-3 p-2")}>
          {renderGroup("Core", core, WrenchIcon)}
          {renderGroup("Plugin", plugin, PuzzleIcon)}
        </div>
      )}

      <Dialog open={!!inspecting} onOpenChange={(o) => { if (!o) setInspecting(null) }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{inspecting?.name}</DialogTitle>
            <DialogDescription>
              {inspecting?.source === "plugin" ? `Plugin: ${inspecting?.pluginId ?? "unknown"}` : "Core tool"}
              {inspecting?.description && <> · {inspecting.description}</>}
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            <pre className="whitespace-pre-wrap break-words rounded bg-muted/40 p-3 text-[11px] font-mono text-muted-foreground">
              {inspecting?.schema ? JSON.stringify(inspecting.schema, null, 2) : "No schema provided."}
            </pre>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  )
}
