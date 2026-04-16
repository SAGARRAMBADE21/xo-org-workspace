import { NextResponse } from "next/server"
import { getAgent, updateAgent } from "../../lib/openclaw-store"
import {
  invokeWebhook,
  getSessionId,
  setSessionId,
  type OpenClawConfig,
  type WakeContext,
} from "../../lib/openclaw-gateway"
import { getRemoteGateway, remoteChat } from "../../lib/openclaw-remote"
import { agentToRemoteConfig, isWsStyleUrl } from "../../lib/openclaw-agent-transport"

/**
 * POST /api/openclaw/chat
 *
 * Resolution order:
 *   1. Registered agent →
 *        a. If URL looks like an OpenClaw v3 gateway (Coder-proxied /chat?coder_session_token=…
 *           or ws(s)://), route through the v3 WebSocket client using the agent's
 *           own URL+token.
 *        b. Otherwise, POST to the webhook URL as before.
 *   2. Remote OpenClaw gateway (OPENCLAW_REMOTE_URL or active profile).
 *   3. Error.
 */
export async function POST(req: Request) {
  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 })
  }

  const { agentId, message, sessionKey } = body as {
    agentId?: string
    message?: string
    sessionKey?: string
  }

  if (!agentId || !message) {
    return NextResponse.json({ ok: false, error: "agentId and message required" }, { status: 400 })
  }

  const runId = `chat_${Date.now().toString(16)}_${Math.random().toString(36).slice(2, 8)}`
  const agent = getAgent(agentId)
  const effectiveSessionKey = sessionKey ?? `agent:${agentId}`

  let webhookError: string | null = null

  // ── Path 1a: registered agent with a v3-shaped gateway URL ─────
  if (agent?.url && isWsStyleUrl(agent.url)) {
    const cfg = agentToRemoteConfig(agent)
    const result = await remoteChat(cfg, {
      agentId,
      sessionKey: effectiveSessionKey,
      message,
      runId,
    })

    if (result.ok) {
      updateAgent(agentId, {
        lastHeartbeatAt: Date.now(),
        totalRuns: agent.totalRuns + 1,
        sessionId: result.sessionId ?? agent.sessionId,
      })
      if (result.sessionId) setSessionId(agentId, result.sessionId)

      return NextResponse.json({
        ok: true,
        source: "agent-ws",
        data: {
          response: result.response ?? "Agent accepted the message.",
          sessionId: result.sessionId,
          usage: result.usage ?? undefined,
          sync: true,
        },
      })
    }

    webhookError = result.error ?? "Agent gateway error"
  }
  // ── Path 1b: registered agent with a plain webhook URL ─────────
  else if (agent?.url) {
    const config: OpenClawConfig = {
      url: agent.url,
      webhookAuthHeader: agent.webhookAuthHeader || undefined,
      customHeaders: agent.customHeaders,
      method: agent.method,
      timeoutSec: agent.timeoutSec,
      sessionKeyStrategy: agent.sessionKeyStrategy,
      sessionKey: agent.fixedSessionKey,
      payloadTemplate: agent.payloadTemplate,
    }

    const wakeCtx: WakeContext = {
      runId,
      agentId,
      agentName: agent.name,
      wakeReason: "chat",
      prompt: message,
      sessionId: agent.sessionId ?? getSessionId(agentId),
    }

    try {
      const result = await invokeWebhook(config, wakeCtx)

      if (result.ok) {
        const agentUpdate: Record<string, unknown> = {
          lastHeartbeatAt: Date.now(),
          totalRuns: agent.totalRuns + 1,
        }
        if (result.sessionId) agentUpdate.sessionId = result.sessionId
        updateAgent(agentId, agentUpdate)

        return NextResponse.json({
          ok: true,
          source: "webhook",
          data: {
            response: result.resultText ?? "Agent accepted the message.",
            sessionId: result.sessionId,
            sync: result.sync,
            executionId: result.executionId,
            usage: result.usage,
          },
        })
      }

      webhookError = result.error ?? "Webhook error"
    } catch (err) {
      webhookError = err instanceof Error ? err.message : String(err)
    }
  }

  // ── Path 2: env/profile remote gateway fallback ────────────────
  const remote = getRemoteGateway()
  if (remote) {
    const result = await remoteChat(remote, {
      agentId,
      sessionKey: effectiveSessionKey,
      message,
      runId,
    })

    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error ?? "Remote gateway error" }, { status: 502 })
    }

    if (result.sessionId) setSessionId(agentId, result.sessionId)

    return NextResponse.json({
      ok: true,
      source: "remote",
      data: {
        response: result.response ?? "Agent accepted the message.",
        sessionId: result.sessionId,
        usage: result.usage ?? undefined,
        sync: true,
      },
    })
  }

  if (webhookError) {
    return NextResponse.json(
      {
        ok: false,
        error: `${webhookError}. Update the agent URL on the Connect Agent page or set OPENCLAW_REMOTE_URL to use a remote gateway.`,
      },
      { status: 502 }
    )
  }

  return NextResponse.json(
    {
      ok: false,
      error:
        "Agent not configured. Register a webhook via the Connect Agent page, or set OPENCLAW_REMOTE_URL to use a remote gateway.",
    },
    { status: 400 }
  )
}
