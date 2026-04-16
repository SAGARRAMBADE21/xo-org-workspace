"use client"

import { create } from "zustand"
import type { GatewayToolsCatalog } from "@/types/openclaw"

interface ToolsStoreState {
  catalog: GatewayToolsCatalog | null
  setCatalog: (catalog: GatewayToolsCatalog) => void
  clear: () => void
}

export const useToolsStore = create<ToolsStoreState>((set) => ({
  catalog: null,
  setCatalog: (catalog) => set({ catalog }),
  clear: () => set({ catalog: null }),
}))
