/**
 * Shared text extraction + delta reconciliation for OpenClaw Gateway v3
 * event payloads. Mirrors Remote Openclaw's `deepExtractText` and
 * `extractIncrementalContent` logic so server-side parsing stays consistent
 * with what the browser client would have produced.
 */

const TEXT_KEYS = ["delta", "chunk", "text", "content", "message", "data", "body"] as const
const MAX_DEPTH = 10

/**
 * Recursively walk a payload looking for the first string found under any of
 * the known text-carrying keys. Handles arrays and nested objects.
 */
export function deepExtractText(payload: unknown, depth = 0): string {
  if (depth > MAX_DEPTH) return ""
  if (typeof payload === "string") return payload
  if (!payload || typeof payload !== "object") return ""

  if (Array.isArray(payload)) {
    let out = ""
    for (const item of payload) {
      const piece = deepExtractText(item, depth + 1)
      if (piece) out += piece
    }
    return out
  }

  const obj = payload as Record<string, unknown>
  for (const key of TEXT_KEYS) {
    const v = obj[key]
    if (typeof v === "string") return v
    if (v && typeof v === "object") {
      const nested = deepExtractText(v, depth + 1)
      if (nested) return nested
    }
  }
  // Fall through: scan remaining values
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") {
      const nested = deepExtractText(value, depth + 1)
      if (nested) return nested
    }
  }
  return ""
}

/**
 * Reconcile the latest chunk against previously-accumulated text.
 *
 *  - First chunk             → emit as-is
 *  - Accumulated pattern     → emit the suffix that is new
 *  - Duplicate/subset        → emit ""
 *  - Independent incremental → emit as-is (caller appends)
 *
 * Returns `{ emit, accumulated }`. Callers keep the `accumulated` value
 * and pass it back on the next call.
 */
export function reconcileDelta(prev: string, next: string): { emit: string; accumulated: string } {
  if (!next) return { emit: "", accumulated: prev }
  if (!prev) return { emit: next, accumulated: next }
  if (next.startsWith(prev)) {
    const suffix = next.slice(prev.length)
    return { emit: suffix, accumulated: next }
  }
  if (prev.startsWith(next)) {
    return { emit: "", accumulated: prev }
  }
  return { emit: next, accumulated: prev + next }
}

/**
 * Token usage shape the gateway surfaces on `chat.final` / `chat.complete`
 * or inline in delta frames.
 */
export interface TokenUsage {
  inputTokens?: number
  outputTokens?: number
  model?: string
  costUsd?: number
}

export function extractUsage(payload: unknown): TokenUsage | null {
  if (!payload || typeof payload !== "object") return null
  const obj = payload as Record<string, unknown>
  const raw = (obj.usage ?? obj.tokenUsage) as Record<string, unknown> | undefined
  if (!raw || typeof raw !== "object") return null
  const u: TokenUsage = {}
  if (typeof raw.inputTokens === "number") u.inputTokens = raw.inputTokens
  if (typeof raw.outputTokens === "number") u.outputTokens = raw.outputTokens
  if (typeof raw.model === "string") u.model = raw.model
  if (typeof raw.costUsd === "number") u.costUsd = raw.costUsd
  // Also support snake_case variants
  if (typeof raw.input_tokens === "number" && u.inputTokens === undefined) u.inputTokens = raw.input_tokens as number
  if (typeof raw.output_tokens === "number" && u.outputTokens === undefined) u.outputTokens = raw.output_tokens as number
  if (typeof raw.cost_usd === "number" && u.costUsd === undefined) u.costUsd = raw.cost_usd as number
  return Object.keys(u).length > 0 ? u : null
}
