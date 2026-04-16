/**
 * Shared OpenClaw domain types for xo-org.
 *
 * Field names intentionally match Remote Openclaw's types so helpers ported
 * from that repo continue to work with minimal changes.
 */

export type ConnectionState = "idle" | "connecting" | "connected" | "error" | "reconnecting"

export interface ConnectionInfo {
  state: ConnectionState
  error: string | null
  grantedScopes: string[]
  reconnectAttempt: number
  updatedAt: number
}

export interface GatewayProfile {
  id: string
  name: string
  url: string
  token: string | null
  mode: "direct" | "gateway_proxy" | "ws"
  role: string
  scopes: string[]
  clientMode: string
  timeoutSec?: number
  createdAt: number
}

export interface ChatMessage {
  id: string
  role: "user" | "agent"
  content: string
  timestamp: number
  activity?: ActivityInfo[]
  usage?: TokenUsage
}

export interface ActivityInfo {
  kind: "thought" | "tool_use" | "tool_result"
  content: string
  toolName?: string
}

export interface TokenUsage {
  inputTokens?: number
  outputTokens?: number
  model?: string
  costUsd?: number
}

export interface ChatDelta {
  kind: "text" | "replace" | "activity"
  content: string
  toolName?: string
  usage?: TokenUsage
}

export type FileKind = "file" | "directory"

export interface FileEntry {
  path: string
  name: string
  kind: FileKind
  size: number
  modifiedMs: number
}

export interface FileStat {
  path: string
  kind: FileKind
  size: number
  modifiedMs: number
}

export interface OpenTab {
  id: string
  path: string
  name: string
  content: string
  isDirty: boolean
}

export interface ApprovalRequest {
  id: string
  action: string
  description?: string
  riskLevel?: "low" | "medium" | "high"
  details?: Record<string, unknown>
  timestamp: number
}

export type ApprovalDecision = "approved" | "rejected"

// ─── Relay-style RPC surface ─────────────────────────────────

export interface GatewaySessionSummary {
  key: string
  kind?: string
  model?: string | null
  title?: string | null
  updatedMs?: number
  messageCount?: number
}

export interface GatewayChatMessage {
  id: string
  role: "user" | "agent" | "system"
  text: string
  createdMs: number
}

export interface GatewayModelChoice {
  value: string
  label: string
  provider?: string
}

export interface GatewayCronJob {
  id: string
  name: string
  schedule: string
  target: string
  state?: string
  params?: Record<string, unknown>
  lastRunMs?: number
  nextRunMs?: number
}

export interface GatewayCreateCronJobInput {
  name: string
  schedule: string
  target: string
  state?: string
  params?: Record<string, unknown>
}

export type GatewayUpdateCronJobInput = Partial<GatewayCronJob> & { id: string }

export interface GatewayToolEntry {
  name: string
  description?: string
  source: "core" | "plugin"
  pluginId?: string
  schema?: Record<string, unknown>
}

export interface GatewayToolsCatalog {
  tools: GatewayToolEntry[]
}

export interface GatewayErrorDetails {
  code: string
  requestId?: string
  meta?: Record<string, unknown>
}
