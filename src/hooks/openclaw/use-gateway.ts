"use client"

import { useCallback } from "react"
import { useProfilesStore } from "@/stores/openclaw-profiles-store"
import { useConnectionStore } from "@/stores/openclaw-connection-store"
import { useChatStore } from "@/stores/openclaw-chat-store"
import { useWorkspaceStore } from "@/stores/openclaw-workspace-store"
import { useApprovalStore } from "@/stores/openclaw-approval-store"
import { DeviceIdentityManager } from "@/lib/openclaw/device-identity"
import { OpenClawGatewayClient } from "@/lib/openclaw/protocol/gateway-client"
import { RemoteFileService } from "@/lib/openclaw/services/remote-file-service"
import { ChatService } from "@/lib/openclaw/services/chat-service"
import { ApprovalService } from "@/lib/openclaw/services/approval-service"
import type { GatewayProfile } from "@/types/openclaw"

/**
 * Browser-direct gateway manager.
 *
 * Mirrors Remote Openclaw's `useGateway`: creates a live WebSocket v3
 * client in the browser and wires the ChatService / RemoteFileService /
 * ApprovalService into zustand stores.
 */
export function useGateway() {
  const profiles = useProfilesStore((s) => s.profiles)
  const state = useConnectionStore((s) => s.state)
  const error = useConnectionStore((s) => s.error)
  const setConnecting = useConnectionStore((s) => s.setConnecting)
  const setConnected = useConnectionStore((s) => s.setConnected)
  const setError = useConnectionStore((s) => s.setError)
  const setDisconnected = useConnectionStore((s) => s.setDisconnected)
  const setReconnecting = useConnectionStore((s) => s.setReconnecting)

  const connectWithProfile = useCallback(
    async (profile: GatewayProfile | { id: string | null; url: string; token: string | null; role?: string; scopes?: string[]; clientMode?: string; name?: string }) => {
      const snapshot = useConnectionStore.getState()
      // Skip if we already have a live connection for the same URL+token.
      if (
        snapshot.state === "connected" &&
        snapshot.client?.isConnected &&
        snapshot.profileId === (profile.id ?? null) &&
        snapshot.services
      ) {
        return
      }

      // Tear down any existing live client before replacing it.
      const { services: oldServices, client: oldClient } = snapshot
      if (oldServices) {
        try { oldServices.chat.destroy() } catch { /* ignore */ }
        try { oldServices.approval.destroy() } catch { /* ignore */ }
      }
      if (oldClient) {
        try { oldClient.disconnect() } catch { /* ignore */ }
      }

      setConnecting(profile.id ?? "ephemeral")

      try {
        const identity = new DeviceIdentityManager()
        const client = new OpenClawGatewayClient(
          {
            url: profile.url,
            token: profile.token ?? null,
            clientId: "openclaw-control-ui",
            clientMode: profile.clientMode || "ui",
            role: profile.role || "operator",
            scopes: (profile.scopes && profile.scopes.length > 0)
              ? profile.scopes
              : ["operator.read", "operator.write"],
          },
          identity
        )

        // Some gateways (Coder-proxied Openclaw) embed the session key in
        // the URL query (e.g. `?session=agent:main:main`). Prefer that so
        // we don't fabricate a client-side UUID the gateway doesn't know.
        let preferredSessionKey: string | null = null
        try {
          const u = new URL(profile.url)
          preferredSessionKey = u.searchParams.get("session")
        } catch { /* ignore */ }

        const fileService = new RemoteFileService(client)
        const chatService = new ChatService(client, preferredSessionKey)
        const approvalService = new ApprovalService(client)

        chatService.setDeltaHandler((delta) => {
          if (delta.kind === "text") {
            useChatStore.getState().appendDelta(delta.content)
          } else if (delta.kind === "activity") {
            useChatStore.getState().addActivity({
              kind: delta.toolName ? "tool_use" : "thought",
              content: delta.content,
              toolName: delta.toolName,
            })
          }
          if (delta.usage) {
            useChatStore.getState().setTokenUsage(delta.usage)
          }
        })

        chatService.setCompleteHandler((usage) => {
          useChatStore.getState().finalizeDelta()
          if (usage) useChatStore.getState().setTokenUsage(usage)
        })

        approvalService.setRequestHandler((request) => {
          useApprovalStore.getState().addRequest(request)
        })

        client.on("disconnected", () => {
          // Gateway closed the socket. Don't surface as "error" unless the
          // client gives up reconnecting — transient closes just mean the
          // browser will retry.
          const s = useConnectionStore.getState().state
          if (s !== "reconnecting") setDisconnected()
        })
        client.on("error", (params) => {
          // Only surface the badge as "error" when we weren't already in a
          // healthy or reconnecting state. Transient socket errors during
          // reconnect are noise.
          const s = useConnectionStore.getState().state
          if (s === "connected" || s === "reconnecting") return
          setError((params.message as string) ?? "Connection error")
        })
        client.on("reconnecting", (params) => {
          const attempt = typeof params.attempt === "number" ? params.attempt : 1
          setReconnecting(attempt)
        })

        await client.connect()
        await chatService.init()

        setConnected(
          client,
          { file: fileService, chat: chatService, approval: approvalService },
          profile.scopes ?? ["operator.read", "operator.write"],
          profile.id ?? null
        )
      } catch (err) {
        setError(err instanceof Error ? err.message : "Connection failed")
      }
    },
    [setConnecting, setConnected, setError, setDisconnected, setReconnecting]
  )

  const connect = useCallback(
    async (profileId: string) => {
      const profile = profiles.find((p) => p.id === profileId)
      if (!profile) { setError("Profile not found"); return }
      await connectWithProfile(profile)
    },
    [profiles, connectWithProfile, setError]
  )

  const disconnect = useCallback(() => {
    const { services, client } = useConnectionStore.getState()
    if (services) {
      try { services.chat.destroy() } catch { /* ignore */ }
      try { services.approval.destroy() } catch { /* ignore */ }
    }
    try { client?.disconnect() } catch { /* ignore */ }
    useChatStore.getState().clear()
    useWorkspaceStore.getState().clear()
    useApprovalStore.getState().clear()
    setDisconnected()
  }, [setDisconnected])

  return { state, error, connect, connectWithProfile, disconnect }
}
