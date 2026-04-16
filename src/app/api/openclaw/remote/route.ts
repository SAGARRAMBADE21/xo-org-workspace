import { NextResponse } from "next/server"
import { getRemoteGateway, remoteProbe } from "../../lib/openclaw-remote"
import { getDeviceIdentity } from "../../lib/openclaw-device"
import { getWsClient, normalizeWsUrl } from "../../lib/openclaw-ws"
import { getConnectionInfo } from "../../lib/openclaw-connection-state"

/**
 * GET /api/openclaw/remote
 *
 * Report the configured remote OpenClaw gateway (if any), probe
 * reachability, and surface the live connection-state tracker so the UI
 * can reflect reconnects without re-probing.
 */
export async function GET() {
  const cfg = getRemoteGateway()
  if (!cfg) {
    return NextResponse.json({
      ok: true,
      configured: false,
      message: "No remote gateway configured — set OPENCLAW_REMOTE_URL or activate a profile.",
      connection: getConnectionInfo(),
    })
  }

  if (cfg.mode === "ws") {
    const identity = getDeviceIdentity()
    const start = Date.now()
    try {
      const client = getWsClient({
        url: cfg.url,
        token: cfg.token,
        role: cfg.role,
        scopes: cfg.scopes,
        clientMode: cfg.clientMode,
      })
      await client.ensureConnected()
      return NextResponse.json({
        ok: true,
        configured: true,
        url: normalizeWsUrl(cfg.url),
        mode: cfg.mode,
        role: cfg.role,
        scopes: cfg.scopes,
        clientMode: cfg.clientMode,
        timeoutSec: cfg.timeoutSec,
        hasToken: Boolean(cfg.token),
        reachable: true,
        latencyMs: Date.now() - start,
        device: { id: identity.deviceId, publicKey: identity.publicKeyHex },
        connection: getConnectionInfo(),
      })
    } catch (err) {
      return NextResponse.json({
        ok: true,
        configured: true,
        url: normalizeWsUrl(cfg.url),
        mode: cfg.mode,
        role: cfg.role,
        scopes: cfg.scopes,
        clientMode: cfg.clientMode,
        timeoutSec: cfg.timeoutSec,
        hasToken: Boolean(cfg.token),
        reachable: false,
        latencyMs: Date.now() - start,
        error: err instanceof Error ? err.message : String(err),
        device: { id: identity.deviceId, publicKey: identity.publicKeyHex },
        connection: getConnectionInfo(),
      })
    }
  }

  const probe = await remoteProbe(cfg)

  return NextResponse.json({
    ok: true,
    configured: true,
    url: cfg.url,
    mode: cfg.mode,
    role: cfg.role,
    scopes: cfg.scopes,
    clientMode: cfg.clientMode,
    timeoutSec: cfg.timeoutSec,
    hasToken: Boolean(cfg.token),
    reachable: probe.ok,
    latencyMs: probe.latencyMs,
    error: probe.error,
    connection: getConnectionInfo(),
  })
}
