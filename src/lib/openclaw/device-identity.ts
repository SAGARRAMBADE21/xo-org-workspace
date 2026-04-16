"use client"

import * as ed from '@noble/ed25519';
import { sha512 } from '@noble/hashes/sha2.js';

// @noble/ed25519 v3+ intentionally ships without SHA-512 — callers must
// inject a synchronous implementation before any `sign` / `getPublicKey`
// call, otherwise the library throws `hashes.sha512 not set`. Wire it at
// module scope so every consumer of DeviceIdentityManager is covered.
if (!ed.hashes.sha512) {
  ed.hashes.sha512 = sha512;
}

const STORAGE_KEY = 'xo-org-device-identity-v1';

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

export class DeviceIdentityManager {
  private privateKey: Uint8Array;
  private publicKey: Uint8Array;
  private deviceId: string;

  constructor() {
    const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (stored) {
      const data = JSON.parse(stored) as { privateKeyHex: string };
      this.privateKey = hexToBytes(data.privateKeyHex);
    } else {
      this.privateKey = ed.utils.randomSecretKey();
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ privateKeyHex: bytesToHex(this.privateKey) })
        );
      }
    }

    this.publicKey = ed.getPublicKey(this.privateKey);
    this.deviceId = bytesToHex(this.publicKey).slice(0, 16);
  }

  async sign(message: Uint8Array): Promise<Uint8Array> {
    return ed.signAsync(message, this.privateKey);
  }

  getPublicKeyHex(): string {
    return bytesToHex(this.publicKey);
  }

  getDeviceId(): string {
    return this.deviceId;
  }
}
