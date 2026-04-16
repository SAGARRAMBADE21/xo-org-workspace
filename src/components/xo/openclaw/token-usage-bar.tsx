"use client"

import { useChatStore } from "@/stores/openclaw-chat-store"

function formatNumber(n: number | undefined): string {
  if (typeof n !== "number") return "—"
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`
  return String(n)
}

export function TokenUsageBar() {
  const usage = useChatStore((s) => s.tokenUsage)
  if (!usage) return null

  const segments: string[] = []
  if (usage.inputTokens !== undefined || usage.outputTokens !== undefined) {
    segments.push(`${formatNumber(usage.inputTokens)} in / ${formatNumber(usage.outputTokens)} out`)
  }
  if (usage.model) segments.push(usage.model)
  if (typeof usage.costUsd === "number") segments.push(`$${usage.costUsd.toFixed(4)}`)

  if (!segments.length) return null

  return (
    <div className="inline-flex items-center gap-2 rounded-full border border-border/60 bg-muted/30 px-2.5 py-0.5 text-[10px] font-mono text-muted-foreground">
      {segments.map((s, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1 text-muted-foreground/40">·</span>}
          {s}
        </span>
      ))}
    </div>
  )
}
