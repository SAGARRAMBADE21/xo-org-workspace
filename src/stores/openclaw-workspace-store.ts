"use client"

import { create } from "zustand"
import type { FileEntry, OpenTab } from "@/types/openclaw"

interface WorkspaceStoreState {
  tree: Record<string, FileEntry[]>
  expandedDirs: Set<string>
  openTabs: OpenTab[]
  activeTabId: string | null

  setDirectoryContents: (path: string, entries: FileEntry[]) => void
  toggleDir: (path: string) => void
  openFile: (path: string, name: string, content: string) => void
  closeTab: (id: string) => void
  setActiveTab: (id: string | null) => void
  updateFileContent: (id: string, content: string) => void
  markClean: (id: string) => void
  clear: () => void
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  tree: {},
  expandedDirs: new Set<string>(),
  openTabs: [],
  activeTabId: null,

  setDirectoryContents: (path, entries) =>
    set({ tree: { ...get().tree, [path]: entries } }),

  toggleDir: (path) => {
    const next = new Set(get().expandedDirs)
    if (next.has(path)) next.delete(path)
    else next.add(path)
    set({ expandedDirs: next })
  },

  openFile: (path, name, content) => {
    const { openTabs } = get()
    const existing = openTabs.find((t) => t.path === path)
    if (existing) {
      set({ activeTabId: existing.id })
      return
    }
    const tab: OpenTab = {
      id: crypto.randomUUID(),
      path,
      name,
      content,
      isDirty: false,
    }
    set({ openTabs: [...openTabs, tab], activeTabId: tab.id })
  },

  closeTab: (id) => {
    const { openTabs, activeTabId } = get()
    const filtered = openTabs.filter((t) => t.id !== id)
    set({
      openTabs: filtered,
      activeTabId: activeTabId === id ? (filtered[filtered.length - 1]?.id ?? null) : activeTabId,
    })
  },

  setActiveTab: (id) => set({ activeTabId: id }),

  updateFileContent: (id, content) =>
    set({
      openTabs: get().openTabs.map((t) =>
        t.id === id ? { ...t, content, isDirty: true } : t
      ),
    }),

  markClean: (id) =>
    set({
      openTabs: get().openTabs.map((t) => (t.id === id ? { ...t, isDirty: false } : t)),
    }),

  clear: () =>
    set({
      tree: {},
      expandedDirs: new Set<string>(),
      openTabs: [],
      activeTabId: null,
    }),
}))
