"use client"

import { useCallback, useEffect } from "react"
import { useCronStore } from "@/stores/openclaw-cron-store"
import type {
  GatewayCreateCronJobInput,
  GatewayCronJob,
  GatewayUpdateCronJobInput,
} from "@/types/openclaw"

export function useCron(pollMs = 0) {
  const jobs = useCronStore((s) => s.jobs)
  const setAll = useCronStore((s) => s.setAll)
  const upsert = useCronStore((s) => s.upsert)
  const removeStore = useCronStore((s) => s.remove)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/openclaw/cron", { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; jobs?: GatewayCronJob[] }
      if (data.ok) setAll(data.jobs ?? [])
    } catch { /* transient */ }
  }, [setAll])

  useEffect(() => {
    refresh()
    if (pollMs > 0) {
      const t = setInterval(refresh, pollMs)
      return () => clearInterval(t)
    }
  }, [refresh, pollMs])

  const create = useCallback(async (input: GatewayCreateCronJobInput) => {
    const res = await fetch("/api/openclaw/cron", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? "Failed to create job")
    if (data.id) upsert({ ...input, id: String(data.id) } as GatewayCronJob)
    await refresh()
    return data.id as string | null
  }, [upsert, refresh])

  const update = useCallback(async (input: GatewayUpdateCronJobInput) => {
    const res = await fetch(`/api/openclaw/cron/${encodeURIComponent(input.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? "Failed to update")
    upsert({ ...(jobs.find((j) => j.id === input.id) ?? { id: input.id } as GatewayCronJob), ...input })
  }, [jobs, upsert])

  const remove = useCallback(async (id: string) => {
    const res = await fetch(`/api/openclaw/cron/${encodeURIComponent(id)}`, { method: "DELETE" })
    const data = await res.json()
    if (!data.ok) throw new Error(data.error ?? "Failed to delete")
    removeStore(id)
  }, [removeStore])

  return { jobs, refresh, create, update, remove }
}
