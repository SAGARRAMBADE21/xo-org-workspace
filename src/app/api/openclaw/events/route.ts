import { subscribeConnection, getConnectionInfo } from "../../lib/openclaw-connection-state"
import {
  onNewApproval,
  wireApprovalStream,
  getPendingApprovals,
} from "../../lib/openclaw-approval-queue"
import { getRemoteGateway } from "../../lib/openclaw-remote"
import { getWsClient } from "../../lib/openclaw-ws"

/**
 * GET /api/openclaw/events
 *
 * SSE aggregator: pushes every meaningful OpenClaw transition to the
 * browser so it doesn't need to poll. Event names:
 *   - connection            connection-state tracker snapshot
 *   - approval.request      new approval request from the gateway
 *   - token.usage           {usage} object observed in any event
 *
 * The route establishes the live WS client (via approval-queue's
 * wireApprovalStream) and attaches a second event handler for token usage.
 */
export async function GET() {
  wireApprovalStream()

  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\n`))
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`))
        } catch { /* already closed */ }
      }

      // Initial connection snapshot + any pending approvals.
      send("connection", getConnectionInfo())
      for (const req of getPendingApprovals()) {
        send("approval.request", req)
      }

      const unsubConn = subscribeConnection((info) => send("connection", info))
      const unsubApproval = onNewApproval((req) => send("approval.request", req))

      // Subscribe for usage events on the ws client when available.
      const cfg = getRemoteGateway()
      let unsubUsage = () => {}
      if (cfg && cfg.mode === "ws") {
        const client = getWsClient({
          url: cfg.url,
          token: cfg.token,
          role: cfg.role,
          scopes: cfg.scopes,
          clientMode: cfg.clientMode,
        })
        unsubUsage = client.onEvent((payload, eventName) => {
          if (eventName === "token.usage") send("token.usage", payload)
        })
      }

      const keepalive = setInterval(() => send("ping", { t: Date.now() }), 25_000)

      // Clean up when the stream is aborted by the client.
      const stop = () => {
        clearInterval(keepalive)
        unsubConn()
        unsubApproval()
        unsubUsage()
      }
      // ReadableStreamDefaultController has no cancel hook; expose stop via the outer cancel.
      ;(controller as unknown as { _stop?: () => void })._stop = stop
    },
    cancel(reason) {
      const stop = (this as unknown as { _stop?: () => void })._stop
      stop?.()
      void reason
    },
  })

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  })
}
