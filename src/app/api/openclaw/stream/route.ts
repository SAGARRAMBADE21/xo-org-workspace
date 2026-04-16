import { getAgent } from "../../lib/openclaw-store"
import { getRemoteGateway } from "../../lib/openclaw-remote"
import { getWsClient } from "../../lib/openclaw-ws"
import { agentToRemoteConfig, isWsStyleUrl } from "../../lib/openclaw-agent-transport"

/**
 * POST /api/openclaw/stream
 *
 * Body: { agentId, sessionKey, message, runId? }
 *
 * Streams OpenClaw Gateway v3 events (chat.delta / streaming.delta /
 * session.tool / chat.final / approval.request / token.usage) as SSE.
 *
 * Resolution order:
 *   1. Registered agent with a v3-shaped URL → stream over that agent's own gateway
 *   2. OPENCLAW_REMOTE_URL / active profile in ws mode
 *   3. 400
 */
export async function POST(req: Request) {
  let body: { agentId?: string; sessionKey?: string; message?: string; runId?: string }
  try { body = await req.json() } catch {
    return new Response("Invalid JSON", { status: 400 })
  }
  if (!body.agentId || !body.sessionKey || !body.message) {
    return new Response("agentId, sessionKey, message required", { status: 400 })
  }

  const agent = getAgent(body.agentId)

  let wsOpts: { url: string; token: string; role: string; scopes: string[]; clientMode: string } | null = null

  if (agent?.url && isWsStyleUrl(agent.url)) {
    const cfg = agentToRemoteConfig(agent)
    wsOpts = {
      url: cfg.url,
      token: cfg.token,
      role: cfg.role,
      scopes: cfg.scopes,
      clientMode: cfg.clientMode,
    }
  } else {
    const cfg = getRemoteGateway()
    if (cfg && cfg.mode === "ws") {
      wsOpts = {
        url: cfg.url,
        token: cfg.token,
        role: cfg.role,
        scopes: cfg.scopes,
        clientMode: cfg.clientMode,
      }
    }
  }

  if (!wsOpts) {
    return new Response("No v3 gateway available (agent URL not ws-shaped and no OPENCLAW_REMOTE_URL in ws mode)", { status: 400 })
  }

  const client = getWsClient(wsOpts)
  const runId = body.runId ?? `stream_${Date.now().toString(16)}`
  const sessionKey = body.sessionKey

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\n`))
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch { /* stream closed */ }
      }

      const unsubscribe = client.onEvent((payload, eventName) => {
        send(eventName, payload)
        if (
          eventName === "chat.final" ||
          eventName === "chat.complete" ||
          eventName === "streaming.complete"
        ) {
          unsubscribe()
          try { controller.close() } catch { /* ignore */ }
        }
      })

      try {
        await client.ensureSubscribed(sessionKey)
        await client.request("chat.send", {
          sessionKey,
          message: body.message,
          idempotencyKey: runId,
        })
      } catch (err) {
        send("error", { message: err instanceof Error ? err.message : String(err) })
        unsubscribe()
        try { controller.close() } catch { /* ignore */ }
      }
    },
    cancel() { /* leave shared client running */ },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  })
}
