"use client"

import { useEffect, useRef } from "react"
import { useProfilesStore } from "@/stores/openclaw-profiles-store"
import { useConnectionStore } from "@/stores/openclaw-connection-store"
import { useGateway } from "@/hooks/openclaw/use-gateway"

interface WsCandidate {
  agentId: string
  name: string
  url: string
  token: string | null
}

/**
 * Mounts once per page group. When the connection is `idle`, tries to
 * establish a browser-direct v3 WebSocket using either:
 *   1. The active profile from the profiles store, or
 *   2. An ephemeral profile derived from a registered v3-shaped agent
 *      (fetched from `/api/openclaw/agents/ws-candidates`).
 */
export function GatewayAutoConnect() {
  const state = useConnectionStore((s) => s.state)
  const activeProfileId = useProfilesStore((s) => s.activeProfileId)
  const profiles = useProfilesStore((s) => s.profiles)
  const { connect, connectWithProfile } = useGateway()
  const startedRef = useRef(false)

  // Reset the one-shot guard when the connection returns to idle (user
  // clicked the badge to retry, or the profile switcher forced a tear-down).
  // That lets this component re-attempt auto-connect on the next tick
  // instead of going dormant after the first error.
  useEffect(() => {
    if (state === "idle") {
      startedRef.current = false
    }
  }, [state])

  useEffect(() => {
    if (startedRef.current) return
    if (state !== "idle") return

    const active = activeProfileId
      ? profiles.find((p) => p.id === activeProfileId)
      : undefined

    if (active && active.mode === "ws") {
      startedRef.current = true
      connect(active.id).catch(() => { /* state store carries the error */ })
      return
    }

    // Fallback: pick the first registered v3-shaped agent and connect
    // with an ephemeral (non-persisted) profile.
    let cancelled = false
    fetch("/api/openclaw/agents/ws-candidates", { cache: "no-store" })
      .then((res) => res.json() as Promise<{ ok: boolean; agents?: WsCandidate[] }>)
      .then((data) => {
        if (cancelled || startedRef.current) return
        const candidate = data.ok ? data.agents?.[0] : undefined
        if (!candidate) return
        startedRef.current = true
        connectWithProfile({
          id: null,
          name: candidate.name,
          url: candidate.url,
          token: candidate.token,
          role: "operator",
          scopes: ["operator.read", "operator.write"],
          clientMode: "ui",
        }).catch(() => { /* surfaced via store */ })
      })
      .catch(() => { /* ignore */ })

    return () => { cancelled = true }
  }, [state, activeProfileId, profiles, connect, connectWithProfile])

  return null
}
