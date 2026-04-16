"use client"

import { create } from "zustand"
import type { GatewayModelChoice } from "@/types/openclaw"

interface ModelsStoreState {
  models: GatewayModelChoice[]
  loaded: boolean
  setAll: (models: GatewayModelChoice[]) => void
  clear: () => void
}

export const useModelsStore = create<ModelsStoreState>((set) => ({
  models: [],
  loaded: false,
  setAll: (models) => set({ models, loaded: true }),
  clear: () => set({ models: [], loaded: false }),
}))
