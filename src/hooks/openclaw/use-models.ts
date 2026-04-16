"use client"

import { useCallback, useEffect, useState } from "react"
import { useModelsStore } from "@/stores/openclaw-models-store"
import type { GatewayModelChoice } from "@/types/openclaw"

export function useModels() {
  const models = useModelsStore((s) => s.models)
  const loaded = useModelsStore((s) => s.loaded)
  const setAll = useModelsStore((s) => s.setAll)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/openclaw/models", { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; models?: GatewayModelChoice[] }
      if (data.ok) setAll(data.models ?? [])
    } catch { /* transient */ }
  }, [setAll])

  useEffect(() => { if (!loaded) refresh() }, [loaded, refresh])

  return { models, loaded, refresh }
}

export function useSessionModel(sessionKey: string | null) {
  const [model, setModelState] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    if (!sessionKey) { setModelState(null); return }
    try {
      const res = await fetch(`/api/openclaw/sessions/${encodeURIComponent(sessionKey)}`, { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; model?: string | null }
      if (data.ok) setModelState(data.model ?? null)
    } catch { /* transient */ }
  }, [sessionKey])

  useEffect(() => { refresh() }, [refresh])

  const setModel = useCallback(async (next: string | null) => {
    if (!sessionKey) return
    const res = await fetch(`/api/openclaw/sessions/${encodeURIComponent(sessionKey)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: next }),
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? "Failed to set model")
    setModelState(next)
  }, [sessionKey])

  return { model, setModel, refresh }
}
