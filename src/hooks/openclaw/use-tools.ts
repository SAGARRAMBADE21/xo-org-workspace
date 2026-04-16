"use client"

import { useCallback, useEffect } from "react"
import { useToolsStore } from "@/stores/openclaw-tools-store"
import type { GatewayToolsCatalog } from "@/types/openclaw"

export function useTools() {
  const catalog = useToolsStore((s) => s.catalog)
  const setCatalog = useToolsStore((s) => s.setCatalog)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/openclaw/tools", { cache: "no-store" })
      const data = (await res.json()) as { ok: boolean; catalog?: GatewayToolsCatalog }
      if (data.ok && data.catalog) setCatalog(data.catalog)
    } catch { /* transient */ }
  }, [setCatalog])

  useEffect(() => { if (!catalog) refresh() }, [catalog, refresh])

  return { catalog, refresh }
}
