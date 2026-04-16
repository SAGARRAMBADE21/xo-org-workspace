"use client"

import { create } from "zustand"
import type { ConnectionInfo, ConnectionState } from "@/types/openclaw"
import type { OpenClawGatewayClient } from "@/lib/openclaw/protocol/gateway-client"
import type { ChatService } from "@/lib/openclaw/services/chat-service"
import type { RemoteFileService } from "@/lib/openclaw/services/remote-file-service"
import type { ApprovalService } from "@/lib/openclaw/services/approval-service"

export interface ConnectionServices {
  file: RemoteFileService
  chat: ChatService
  approval: ApprovalService
}

interface ConnectionStoreState extends ConnectionInfo {
  client: OpenClawGatewayClient | null
  services: ConnectionServices | null
  profileId: string | null

  setConnecting: (profileId: string) => void
  setConnected: (
    client: OpenClawGatewayClient,
    services: ConnectionServices,
    grantedScopes: string[],
    profileId: string | null
  ) => void
  setReconnecting: (attempt: number) => void
  setError: (error: string) => void
  setDisconnected: () => void
  hydrate: (info: ConnectionInfo) => void
}

const initial: ConnectionInfo & { client: null; services: null; profileId: null } = {
  state: "idle" as ConnectionState,
  error: null,
  grantedScopes: [],
  reconnectAttempt: 0,
  updatedAt: 0,
  client: null,
  services: null,
  profileId: null,
}

export const useConnectionStore = create<ConnectionStoreState>((set, get) => ({
  ...initial,

  setConnecting: (profileId) =>
    set({ state: "connecting", error: null, grantedScopes: [], reconnectAttempt: 0, profileId, updatedAt: Date.now() }),

  setConnected: (client, services, grantedScopes, profileId) => {
    // Tear down any stale connection before replacing it.
    const { client: oldClient, services: oldServices } = get()
    if (oldServices && oldServices !== services) {
      try { oldServices.chat.destroy() } catch { /* ignore */ }
      try { oldServices.approval.destroy() } catch { /* ignore */ }
    }
    if (oldClient && oldClient !== client) {
      try { oldClient.disconnect() } catch { /* ignore */ }
    }
    set({
      state: "connected",
      client,
      services,
      grantedScopes,
      profileId,
      error: null,
      reconnectAttempt: 0,
      updatedAt: Date.now(),
    })
  },

  setReconnecting: (attempt) =>
    set({ state: "reconnecting", reconnectAttempt: attempt, updatedAt: Date.now() }),

  setError: (error) => set({ state: "error", error, updatedAt: Date.now() }),

  setDisconnected: () => set({
    ...initial,
    updatedAt: Date.now(),
  }),

  hydrate: (info) => set({
    state: info.state,
    error: info.error,
    grantedScopes: info.grantedScopes,
    reconnectAttempt: info.reconnectAttempt,
    updatedAt: info.updatedAt,
  }),
}))
