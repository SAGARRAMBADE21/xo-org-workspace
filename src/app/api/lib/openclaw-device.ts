/**
 * Ed25519 device identity for OpenClaw v3 handshake.
 *
 * Persists a private key in `.data/openclaw-device.json` and derives the
 * device id from the first 16 hex chars of the public key (same rule as the
 * Remote Openclaw browser client).
 */

import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const STORE_PATH = path.join(process.cwd(), ".data", "openclaw-device.json")

interface StoredIdentity {
  privateKeyPem: string
  publicKeyHex: string
}

function bytesToHex(buf: Uint8Array | Buffer): string {
  return Buffer.from(buf).toString("hex")
}

function loadOrCreate(): StoredIdentity {
  try {
    if (fs.existsSync(STORE_PATH)) {
      return JSON.parse(fs.readFileSync(STORE_PATH, "utf-8")) as StoredIdentity
    }
  } catch { /* regenerate */ }

  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519")
  const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string
  const rawPublic = publicKey.export({ type: "spki", format: "der" }) as Buffer
  // Ed25519 SPKI DER suffix is the 32-byte raw public key
  const publicKeyHex = bytesToHex(rawPublic.subarray(rawPublic.length - 32))

  const identity: StoredIdentity = { privateKeyPem, publicKeyHex }
  try {
    fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true })
    fs.writeFileSync(STORE_PATH, JSON.stringify(identity, null, 2))
  } catch { /* best effort */ }
  return identity
}

export class DeviceIdentity {
  private privateKey: crypto.KeyObject
  readonly publicKeyHex: string
  readonly deviceId: string

  constructor() {
    const stored = loadOrCreate()
    this.privateKey = crypto.createPrivateKey(stored.privateKeyPem)
    this.publicKeyHex = stored.publicKeyHex
    this.deviceId = stored.publicKeyHex.slice(0, 16)
  }

  signHex(message: string | Uint8Array): string {
    const data = typeof message === "string" ? Buffer.from(message, "utf-8") : Buffer.from(message)
    const sig = crypto.sign(null, data, this.privateKey)
    return bytesToHex(sig)
  }
}

let singleton: DeviceIdentity | null = null
export function getDeviceIdentity(): DeviceIdentity {
  if (!singleton) singleton = new DeviceIdentity()
  return singleton
}
