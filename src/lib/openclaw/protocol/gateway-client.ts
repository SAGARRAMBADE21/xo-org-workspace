"use client"

import { DeviceIdentityManager } from '../device-identity';
import type { ConnectionConfig, Frame, ResFrame, EventFrame } from './types';

type EventHandler = (params: Record<string, unknown>) => void;

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class OpenClawGatewayClient {
  private ws: WebSocket | null = null;
  private requestId = 0;
  private pending = new Map<string, PendingRequest>();
  private listeners = new Map<string, Set<EventHandler>>();
  private identity: DeviceIdentityManager;
  private config: ConnectionConfig;
  private intentionalClose = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private activeUrl: string;

  constructor(config: ConnectionConfig, identity: DeviceIdentityManager) {
    this.config = config;
    this.identity = identity;
    this.activeUrl = OpenClawGatewayClient.normalizeUrl(config.url);
  }

  /** Convert http(s):// to ws(s):// and clean up URL */
  private static normalizeUrl(url: string): string {
    let normalized = url.trim();

    if (normalized.startsWith('https://')) {
      normalized = 'wss://' + normalized.slice('https://'.length);
    } else if (normalized.startsWith('http://')) {
      normalized = 'ws://' + normalized.slice('http://'.length);
    }

    try {
      const parsed = new URL(normalized);
      if (parsed.pathname === '/chat' || parsed.pathname === '/chat/') {
        parsed.pathname = '/';
      }
      if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
        parsed.pathname = parsed.pathname.replace(/\/+$/, '');
      }
      return parsed.toString().replace(/\/$/, '');
    } catch {
      return normalized;
    }
  }

  async connect(): Promise<void> {
    this.intentionalClose = false;
    this.reconnectAttempts = 0;

    const primaryUrl = OpenClawGatewayClient.normalizeUrl(this.config.url);
    await this.doConnect(primaryUrl);
    this.activeUrl = primaryUrl;
  }

  private doConnect(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      console.log(`[XO Gateway] Connecting to: ${url}`);
      try {
        this.ws = new WebSocket(url);
      } catch (err) {
        console.error(`[XO Gateway] WebSocket constructor failed:`, err);
        reject(new Error(`Failed to create WebSocket: ${err}`));
        return;
      }

      let authenticated = false;

      const onError = () => {
        if (!authenticated) {
          cleanup();
          reject(new Error(`Could not connect to ${url}`));
        }
      };

      const onClose = (ev: CloseEvent) => {
        if (!authenticated) {
          console.warn(`[XO Gateway] WebSocket closed — code: ${ev.code}, reason: "${ev.reason}", wasClean: ${ev.wasClean}`);
          cleanup();
          reject(new Error(`WebSocket closed before authentication (code: ${ev.code}, reason: ${ev.reason || 'none'})`));
        }
      };

      const onMessage = async (msgEv: MessageEvent) => {
        const raw = msgEv.data as string;

        let frame: Frame;
        try {
          frame = JSON.parse(raw) as Frame;
        } catch {
          return;
        }

        if (frame.type === 'event') {
          const evFrame = frame as EventFrame;
          if (evFrame.event === 'connect.challenge') {
            try {
              await this.handleChallenge(evFrame.payload);
              authenticated = true;
              cleanup();
              this.setupMessageHandler();
              this.setupCloseHandler();
              this.emit('connected', {});
              resolve();
            } catch (err) {
              cleanup();
              reject(err);
            }
            return;
          }
        }

        if (frame.type === 'res') {
          this.handleResponse(frame as ResFrame);
        }
      };

      const cleanup = () => {
        this.ws?.removeEventListener('error', onError);
        this.ws?.removeEventListener('close', onClose as EventListener);
        this.ws?.removeEventListener('message', onMessage);
      };

      this.ws.addEventListener('error', onError);
      this.ws.addEventListener('close', onClose as EventListener);
      this.ws.addEventListener('message', onMessage);
      this.ws.addEventListener('open', () => {
        // wait for connect.challenge
      });
    });
  }

  private async handleChallenge(payload: Record<string, unknown>): Promise<void> {
    const nonce = payload.nonce as string;

    const nonceBytes = new TextEncoder().encode(nonce);
    const signature = await this.identity.sign(nonceBytes);
    const signatureHex = Array.from(signature)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const signedAt = Date.now();

    const connectParams: Record<string, unknown> = {
      minProtocol: 3,
      maxProtocol: 3,
      role: this.config.role || 'operator',
      scopes: this.config.scopes.length > 0 ? this.config.scopes : ['operator.read', 'operator.write'],
      device: {
        id: this.identity.getDeviceId(),
        publicKey: this.identity.getPublicKeyHex(),
        signature: signatureHex,
        signedAt,
        nonce,
      },
      client: {
        id: 'openclaw-control-ui',
        version: '1.0.0',
        platform: 'web',
        mode: this.config.clientMode || 'ui',
      },
      locale: typeof navigator !== 'undefined' ? (navigator.language || 'en-US') : 'en-US',
      userAgent: 'xo-cowork-web/1.0.0',
    };

    if (this.config.token) {
      connectParams.auth = { token: this.config.token };
    }

    await this.request('connect', connectParams);
  }

  private messageHandler = (ev: MessageEvent) => {
    let frame: Frame;
    try {
      frame = JSON.parse(ev.data as string) as Frame;
    } catch {
      return;
    }

    switch (frame.type) {
      case 'res':
        this.handleResponse(frame as ResFrame);
        break;
      case 'event':
        this.handleEvent(frame as EventFrame);
        break;
    }
  };

  private closeHandler = () => {
    this.clearPending('WebSocket connection closed');
    this.emit('disconnected', {});
    if (!this.intentionalClose) {
      this.attemptReconnect();
    }
  };

  private errorHandler = () => {
    this.emit('error', { message: 'WebSocket error' });
  };

  private setupMessageHandler(): void {
    if (!this.ws) return;
    this.ws.removeEventListener('message', this.messageHandler as EventListener);
    this.ws.addEventListener('message', this.messageHandler as EventListener);
  }

  private setupCloseHandler(): void {
    if (!this.ws) return;
    this.ws.removeEventListener('close', this.closeHandler);
    this.ws.removeEventListener('error', this.errorHandler);
    this.ws.addEventListener('close', this.closeHandler);
    this.ws.addEventListener('error', this.errorHandler);
  }

  private handleResponse(frame: ResFrame): void {
    const pending = this.pending.get(frame.id);
    if (!pending) return;

    clearTimeout(pending.timer);
    this.pending.delete(frame.id);

    if (frame.error) {
      pending.reject(new Error(`RPC Error [${frame.error.code}]: ${frame.error.message}`));
    } else if (frame.ok === false) {
      pending.reject(new Error(`RPC failed: ${JSON.stringify(frame.payload)}`));
    } else {
      pending.resolve(frame.payload);
    }
  }

  private handleEvent(frame: EventFrame): void {
    this.emit(`event:${frame.event}`, frame.payload ?? (frame as unknown as Record<string, unknown>));
    this.emit('event:*', { ...(frame.payload ?? {}), _event: frame.event });
  }

  request(method: string, params: Record<string, unknown>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket is not connected'));
        return;
      }

      const id = String(++this.requestId);
      const frame = { type: 'req', id, method, params };

      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`RPC timeout for method: ${method}`));
      }, 30000);

      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify(frame));
    });
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.clearPending('Client disconnected');
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.emit('disconnected', {});
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.emit('error', { message: 'Max reconnection attempts reached' });
      return;
    }

    const delay = Math.min(
      1000 * Math.pow(2, this.reconnectAttempts) + Math.random() * 1000,
      30000
    );
    this.reconnectAttempts++;

    this.emit('reconnecting', { attempt: this.reconnectAttempts, delay });

    this.reconnectTimer = setTimeout(async () => {
      try {
        await this.doConnect(this.activeUrl);
        this.reconnectAttempts = 0;
      } catch {
        this.attemptReconnect();
      }
    }, delay);
  }

  private clearPending(reason: string): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  on(event: string, handler: EventHandler): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);
  }

  off(event: string, handler: EventHandler): void {
    this.listeners.get(event)?.delete(handler);
  }

  private emit(event: string, params: Record<string, unknown>): void {
    const handlers = this.listeners.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(params);
        } catch (err) {
          console.error(`Event handler error for ${event}:`, err);
        }
      }
    }
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }
}
