"use client"

import { useCallback } from "react"
import { useWorkspaceStore } from "@/stores/openclaw-workspace-store"
import { useConnectionStore } from "@/stores/openclaw-connection-store"

export type { FileEntry, OpenTab } from "@/types/openclaw"

export function useWorkspace() {
  const tree = useWorkspaceStore((s) => s.tree)
  const expandedDirs = useWorkspaceStore((s) => s.expandedDirs)
  const openTabs = useWorkspaceStore((s) => s.openTabs)
  const activeTabId = useWorkspaceStore((s) => s.activeTabId)
  const fileService = useConnectionStore((s) => s.services?.file)

  const loadDirectory = useCallback(
    async (path: string) => {
      if (!fileService) return
      try {
        const entries = await fileService.list(path)
        useWorkspaceStore.getState().setDirectoryContents(path, entries)
      } catch (err) {
        console.error("Failed to load directory:", path, err)
      }
    },
    [fileService]
  )

  const toggleDirectory = useCallback(
    async (path: string) => {
      const store = useWorkspaceStore.getState()
      if (store.expandedDirs.has(path)) {
        store.toggleDir(path)
      } else {
        store.toggleDir(path)
        await loadDirectory(path)
      }
    },
    [loadDirectory]
  )

  const openFile = useCallback(
    async (path: string, name: string) => {
      if (!fileService) return
      try {
        const content = await fileService.read(path)
        useWorkspaceStore.getState().openFile(path, name, content)
      } catch (err) {
        console.error("Failed to read file:", path, err)
      }
    },
    [fileService]
  )

  const saveFile = useCallback(
    async (tabId: string) => {
      if (!fileService) return
      const tab = useWorkspaceStore.getState().openTabs.find((t) => t.id === tabId)
      if (!tab) return
      try {
        await fileService.write(tab.path, tab.content)
        useWorkspaceStore.getState().markClean(tabId)
      } catch (err) {
        console.error("Failed to save file:", tab.path, err)
      }
    },
    [fileService]
  )

  const deleteFile = useCallback(
    async (path: string) => {
      if (!fileService) return
      try {
        await fileService.delete(path)
        const parentPath = path.split("/").slice(0, -1).join("/") || "/"
        await loadDirectory(parentPath)
      } catch (err) {
        console.error("Failed to delete file:", path, err)
      }
    },
    [fileService, loadDirectory]
  )

  const renameFile = useCallback(
    async (oldPath: string, newPath: string) => {
      if (!fileService) return
      try {
        await fileService.rename(oldPath, newPath)
        const parentPath = oldPath.split("/").slice(0, -1).join("/") || "/"
        await loadDirectory(parentPath)
      } catch (err) {
        console.error("Failed to rename file:", oldPath, err)
      }
    },
    [fileService, loadDirectory]
  )

  const activeTab = openTabs.find((t) => t.id === activeTabId) ?? null

  return {
    tree,
    expandedDirs,
    openTabs,
    activeTabId,
    activeTab,
    loadDirectory,
    toggleDirectory,
    openFile,
    saveFile,
    deleteFile,
    renameFile,
    closeTab: useWorkspaceStore.getState().closeTab,
    setActiveTab: useWorkspaceStore.getState().setActiveTab,
    updateFileContent: useWorkspaceStore.getState().updateFileContent,
  }
}
