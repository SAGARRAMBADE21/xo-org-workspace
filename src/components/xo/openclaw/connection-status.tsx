"use client"

import { Loader2Icon, CircleIcon, CircleAlertIcon, CircleCheckIcon, RefreshCwIcon } from "lucide-react"
import { useConnectionStore } from "@/stores/openclaw-connection-store"
import { useProfilesStore } from "@/stores/openclaw-profiles-store"
import { useGateway } from "@/hooks/openclaw/use-gateway"
import { cn } from "@/lib/utils"

const LABELS: Record<string, string> = {
  idle: "Idle",
  connecting: "Connecting",
  reconnecting: "Reconnecting",
  connected: "Connected",
  error: "Error",
}

interface WsCandidate {
  url: string
  token: string | null
  name: string
}

export function ConnectionStatus({ compact = false }: { compact?: boolean }) {
  const state = useConnectionStore((s) => s.state)
  const error = useConnectionStore((s) => s.error)
  const attempt = useConnectionStore((s) => s.reconnectAttempt)
  const setDisconnected = useConnectionStore((s) => s.setDisconnected)
  const activeProfileId = useProfilesStore((s) => s.activeProfileId)
  const profiles = useProfilesStore((s) => s.profiles)
  const { connect, connectWithProfile } = useGateway()

  const retry = async () => {
    setDisconnected()
    await new Promise((r) => setTimeout(r, 50))
    const active = activeProfileId ? profiles.find((p) => p.id === activeProfileId) : undefined
    if (active && active.mode === "ws") {
      connect(active.id).catch(() => { /* surfaced via store */ })
      return
    }
    try {
      const res = await fetch("/api/openclaw/agents/ws-candidates", { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; agents?: WsCandidate[] }
      const c = data.ok ? data.agents?.[0] : undefined
      if (c) {
        connectWithProfile({
          id: null,
          name: c.name,
          url: c.url,
          token: c.token,
          role: "operator",
          scopes: ["operator.read", "operator.write"],
          clientMode: "ui",
        }).catch(() => { /* ignore */ })
      }
    } catch { /* ignore */ }
  }

  const tone =
    state === "connected" ? "text-primary" :
    state === "error" ? "text-destructive" :
    state === "reconnecting" || state === "connecting" ? "text-amber-400" :
    "text-muted-foreground"

  const Icon =
    state === "connected" ? CircleCheckIcon :
    state === "error" ? CircleAlertIcon :
    state === "connecting" || state === "reconnecting" ? Loader2Icon :
    CircleIcon

  const spinning = state === "connecting" || state === "reconnecting"
  const label = LABELS[state] ?? state
  const suffix = state === "reconnecting" && attempt > 0 ? ` (attempt ${attempt})` : ""
  const clickable = state === "error" || state === "idle"

  const body = (
    <>
      <Icon className={cn(compact ? "size-3" : "size-3.5", spinning && "animate-spin")} />
      {!compact && <span>{label}{suffix}</span>}
      {clickable && <RefreshCwIcon className={cn(compact ? "size-3" : "size-3.5", "opacity-70")} />}
    </>
  )

  const className = cn(
    "inline-flex items-center gap-1.5",
    tone,
    compact ? "text-[10px]" : "text-xs",
    clickable && "cursor-pointer hover:underline"
  )

  if (clickable) {
    return (
      <button type="button" onClick={retry} title={error ?? "Click to retry"} className={className}>
        {body}
      </button>
    )
  }

  return (
    <div className={className} title={error ?? undefined}>
      {body}
    </div>
  )
}
