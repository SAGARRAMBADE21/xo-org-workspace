"""Generate openclaw-errors-to-avoid.docx — a field guide of the gateway
integration pitfalls we hit during the xo-org browser-direct v3 port,
and the one-line rule to avoid each next time.
"""
from docx import Document
from docx.shared import Pt, RGBColor

ERRORS = [
    {
        "title": "1. Invalid connect params: /client/id must match a schema",
        "symptom": '`invalid connect params: at /client/id: must be equal to constant; at /client/id: must match a schema in anyOf`',
        "cause": 'Handshake sent `client.id: "xo-org-server"`, `platform: "node"`, `mode: "server"`. The gateway enforces a JSON-schema allow-list on the `connect` RPC `client` object.',
        "fix": 'Always send `client.id: "openclaw-control-ui"`, `platform: "web"`, `mode: "ui"` — the same shape Remote Openclaw Control UI uses.',
        "file": "src/lib/openclaw/protocol/gateway-client.ts",
    },
    {
        "title": "2. origin not allowed",
        "symptom": '`origin not allowed (open the Control UI from the gateway host or allow it in gateway.controlUi.allowedOrigins)`',
        "cause": 'Node `ws` package (server-side) does not send an Origin header by default, and the browser-direct path once had a stale localhost Origin.',
        "fix": 'For Node-side clients: `new WebSocket(url, { headers: { Origin: deriveOrigin(url) } })` where `deriveOrigin` returns `https://<host>`. For browser: the host page URL must be in `gateway.controlUi.allowedOrigins`.',
        "file": "src/app/api/lib/openclaw-ws.ts",
    },
    {
        "title": "3. invalid sessions.messages.subscribe params: required property 'key'",
        "symptom": "`invalid sessions.messages.subscribe params: must have required property 'key'; at root: unexpected property 'sessionKey'`",
        "cause": 'Some gateway builds changed the subscribe RPC schema from `{sessionKey}` to `{key}`.',
        "fix": 'Subscribe with `{ sessionKey }` first and fall back to `{ key }` on schema error. Apply the same dual-shape pattern to `chat.send` as well.',
        "file": "src/lib/openclaw/services/chat-service.ts",
    },
    {
        "title": "4. hashes.sha512 not set",
        "symptom": '`Couldn\'t connect to the gateway: hashes.sha512 not set`',
        "cause": '@noble/ed25519 v3 removed its built-in SHA-512 — callers must inject `ed.hashes.sha512 = sha512` before any `getPublicKey` or `signAsync` call. We had assumed v3 ships it internally; it does not.',
        "fix": 'At module scope of device-identity.ts: `import { sha512 } from "@noble/hashes/sha2.js"; if (!ed.hashes.sha512) ed.hashes.sha512 = sha512;`.',
        "file": "src/lib/openclaw/device-identity.ts",
    },
    {
        "title": "5. Cascading reply duplication with `Sender (untrusted metadata)` preamble",
        "symptom": 'Assistant bubble shows user prompt + `Sender (untrusted metadata): ... [Tue YYYY-MM-DD UTC]` + each cumulative snapshot of the reply appended back to back.',
        "cause": 'The gateway\'s first event contains the user-prompt echo + Sender metadata preamble. Later events drop the preamble and stream only the growing reply. `extractIncrementalContent` seeded `accumulatedText` with the preamble, so no subsequent snapshot satisfied `startsWith(accumulated)` and each new chunk was appended as a "true incremental".',
        "fix": 'Strip the preamble BEFORE reconciliation: find the LAST `[Wkd YYYY-MM-DD HH:MM UTC]` timestamp, slice after it, remove the user-message echo (case-insensitive, whitespace-collapsed), drop `[[reply_to_current]]`-style directives. Call the stripper inside `handleAnyEvent` before calling `extractIncrementalContent`.',
        "file": "src/lib/openclaw/services/chat-service.ts",
    },
    {
        "title": "6. Chat hangs; user has to reload the browser between turns",
        "symptom": 'First turn works; second turn: composer shows stop icon forever, no reply ever arrives.',
        "cause": 'Some gateway builds drop the per-session `sessions.messages.subscribe` binding after `chat.final`. Without a re-subscribe the browser is still technically connected but receives no events for the next turn.',
        "fix": 'Call `sessions.messages.subscribe` again at the top of every `ChatService.send()`, and reset per-turn state (`accumulatedText`, `seenSeqs`, `hasReceivedDelta`, `hasReceivedAnyText`, `isFinalized`, `idleTimer`).',
        "file": "src/lib/openclaw/services/chat-service.ts",
    },
    {
        "title": "7. Typing a message before the gateway has connected = message disappears",
        "symptom": 'Textarea clears on Enter but no bubble appears; send happened in a vacuum.',
        "cause": '`useChat().sendMessage` used `if (!chatService || !text) return;` — silently dropped the send when the auto-connect had not finished yet.',
        "fix": 'Always `addMessage(userMessage)` first, then if `chatService` is null kick off the auto-connect inline (active profile → `connect(profileId)`, else `/api/openclaw/agents/ws-candidates` → `connectWithProfile(ephemeral)`), re-read `services.chat` from the store, and then send.',
        "file": "src/hooks/openclaw/use-chat.ts",
    },
    {
        "title": "8. Persistent Error badge that never clears",
        "symptom": 'Header badge shows Error, click-to-retry does nothing, GatewayAutoConnect refuses to try again.',
        "cause": '`startedRef` in GatewayAutoConnect latched `true` on the first (failed) attempt and never reset. The manual retry flipped state to idle but the component was already dormant.',
        "fix": 'Add a `useEffect([state])` that sets `startedRef.current = false` when `state === "idle"`. That lets a single click on the Error badge drive a fresh auto-attempt.',
        "file": "src/components/xo/openclaw/gateway-auto-connect.tsx",
    },
    {
        "title": "9. Webhook returned HTTP 404 for a v3 gateway URL",
        "symptom": '`Webhook returned HTTP 404: Not Found` when sending to a registered agent whose URL is the Coder-proxied `/chat?coder_session_token=...`.',
        "cause": 'Our server-side webhook adapter treated every stored agent URL as an HTTP POST endpoint. The Coder-proxied URL only accepts a WebSocket upgrade — POST-ing JSON there always returns 404.',
        "fix": 'Detect v3-shaped URLs (`isWsStyleUrl`: URL path is `/chat`, or query contains `coder_session_token`, or scheme is `ws(s)://`). For those, route through the browser-direct ChatService instead of the Node webhook poster.',
        "file": "src/app/api/lib/openclaw-agent-transport.ts",
    },
    {
        "title": "10. GET /api/openclaw/sessions/<key>/history returns 400",
        "symptom": 'History preloader spams the console with 400s.',
        "cause": '`resolveWsClient(undefined)` errored when neither `OPENCLAW_REMOTE_URL` nor an agent id was provided.',
        "fix": '`useHistory` now takes an optional `agentId` and passes it as a query param. The route returns `{ok:true, messages:[]}` (not 400) when no gateway is available, so the UI can quietly render an empty history.',
        "file": "src/app/api/openclaw/sessions/[key]/history/route.ts",
    },
    {
        "title": "11. Hydration warning on page load",
        "symptom": '`A tree hydrated but some attributes didn\'t match` because the `class` attribute on `<html>` differs between server and client.',
        "cause": 'next-themes toggles a class on `<html>` before React hydrates. Server render lacks that class.',
        "fix": 'Add `suppressHydrationWarning` to both `<html>` and `<body>` in `src/app/layout.tsx`. Next.js treats the theme attribute as expected drift.',
        "file": "src/app/layout.tsx",
    },
]

RULES = [
    "Trust the gateway's exact error message — paste it verbatim into your grep before guessing at root cause.",
    "When a lib changes major version, re-read its README/.d.ts before upgrading — noble v3 intentionally strips SHA-512.",
    "Always write the user's bubble to the store BEFORE checking whether you can send; silent-drop UX is the worst kind of bug.",
    "If the gateway accepts both browser and server connections, prefer browser-direct: the gateway validates Origin, client.id schema, and session key formats against what real Control UIs send.",
    "Every streaming reconciler needs a plan for cumulative snapshots that start with preamble noise. Strip before you reconcile.",
    "Re-subscribe at the top of every chat.send — gateways can quietly drop per-turn subscriptions.",
    "For every one-shot `useRef` latch, also handle the path that flips the latch back (state returns to idle → reset the latch).",
    "When an RPC param schema disagrees, try both shapes (`sessionKey` and `key`) with a fallback rather than betting on one.",
    "Origin header matters for same-origin gateways. Derive it from the WS URL and pass it explicitly for Node-side WebSocket clients.",
    "Keep server-mediated and browser-direct transports strictly separate. Don't have the server try to open a WS against a URL the browser was meant to open.",
]


def add_heading(doc, text, level=1):
    h = doc.add_heading(text, level=level)
    for run in h.runs:
        run.font.color.rgb = RGBColor(0x0B, 0x2B, 0x4A)
    return h


def add_body(doc, text, bold=False, italic=False, size=11):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.bold = bold
    r.italic = italic
    r.font.size = Pt(size)
    return p


def main():
    doc = Document()

    doc.core_properties.title = "OpenClaw integration: errors to avoid"
    doc.core_properties.author = "xo.builder / xo-org"

    add_heading(doc, "OpenClaw integration — errors to avoid", level=0)
    add_body(
        doc,
        (
            "Field notes from the xo-org browser-direct v3 port. Each entry names a "
            "specific failure we hit, the exact gateway / library message, the "
            "root cause, and the minimal code-level rule that prevents it."
        ),
        italic=True,
    )

    add_heading(doc, "Errors encountered", level=1)
    for e in ERRORS:
        add_heading(doc, e["title"], level=2)
        add_body(doc, "Symptom:", bold=True)
        add_body(doc, e["symptom"])
        add_body(doc, "Root cause:", bold=True)
        add_body(doc, e["cause"])
        add_body(doc, "Fix / rule:", bold=True)
        add_body(doc, e["fix"])
        add_body(doc, f"Primary file: {e['file']}", italic=True, size=10)

    add_heading(doc, "General rules to avoid these next time", level=1)
    for r in RULES:
        p = doc.add_paragraph(style="List Bullet")
        p.add_run(r).font.size = Pt(11)

    add_heading(doc, "Quick checklist before shipping a new OpenClaw integration", level=1)
    checklist = [
        "Does `client.id` match the allow-listed Control UI constant?",
        "Are you injecting SHA-512 into @noble/ed25519 v3?",
        "Is the Origin header set (or does the gateway allow your host in `gateway.controlUi.allowedOrigins`)?",
        "Do you strip preamble / user-echo before reconciling streaming deltas?",
        "Do you re-subscribe to the session on every send?",
        "Does your send handler add the user bubble BEFORE checking connection state?",
        "Does your auto-connect guard release itself when state returns to idle?",
        "Do your RPC calls tolerate both sessionKey and key parameter shapes?",
        "Are per-turn state fields cleared between turns (no dirty accumulator leaking across sends)?",
        "Do you distinguish ws-shaped URLs from plain HTTP webhooks before routing?",
    ]
    for item in checklist:
        p = doc.add_paragraph(style="List Number")
        p.add_run(item).font.size = Pt(11)

    out = "openclaw-errors-to-avoid.docx"
    doc.save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
