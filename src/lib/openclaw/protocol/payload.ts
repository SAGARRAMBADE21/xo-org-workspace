import { DeviceIdentityManager } from '../device-identity';

export interface V3PayloadParams {
  deviceId: string;
  clientId: string;
  clientMode: string;
  role: string;
  scopes: string[];
  signedAtMs: number;
  token: string | null;
  nonce: string;
  platform: string;
  deviceFamily: string;
}

export function buildV3Payload(params: V3PayloadParams): string {
  return [
    'v3',
    params.deviceId,
    params.clientId,
    params.clientMode,
    params.role,
    params.scopes.join(','),
    String(params.signedAtMs),
    params.token ?? '',
    params.nonce,
    params.platform,
    params.deviceFamily,
  ].join('|');
}

export async function signPayload(
  payload: string,
  identity: DeviceIdentityManager
): Promise<{ signature: string; publicKey: string }> {
  const payloadBytes = new TextEncoder().encode(payload);
  const signatureBytes = await identity.sign(payloadBytes);
  const signature = bytesToHex(signatureBytes);
  const publicKey = identity.getPublicKeyHex();
  return { signature, publicKey };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
