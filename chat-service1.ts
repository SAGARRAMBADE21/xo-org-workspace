import type { OpenClawGatewayClient } from '../protocol/gateway-client';
import type { ChatDelta, TokenUsage } from '../../types/chat';

export type DeltaHandler = (delta: ChatDelta) => void;
export type CompleteHandler = (usage: TokenUsage | null) => void;

const isDebug = () => typeof localStorage !== 'undefined' && localStorage.getItem('xo-debug') === '1';

export class ChatService {
  private onDelta: DeltaHandler | null = null;
  private onComplete: CompleteHandler | null = null;
  private sessionKey = crypto.randomUUID();
  private seenSeqs = new Set<string>();
  private hasReceivedDelta = false;   // true when delta events arrived (suppresses full-message events)
  private hasReceivedAnyText = false; // true when any text was emitted (enables idle timer finalization)
  private isFinalized = false;
  private accumulatedText = '';  // tracks full text seen so far to detect accumulated vs incremental deltas
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly IDLE_TIMEOUT_MS = 5000;  // auto-finalize after 5s of silence

  constructor(private gateway: OpenClawGatewayClient) {
    // Listen to ALL events via wildcard to catch whatever the server sends
    this.gateway.on('event:*', this.handleAnyEvent);
  }

  async init(): Promise<void> {
    try {
      await this.gateway.request('sessions.messages.subscribe', {
        sessionKey: this.sessionKey,
      });
      console.log(`[XO Chat] Subscribed to session: ${this.sessionKey}`);
    } catch (err) {
      console.warn(`[XO Chat] Subscribe failed (may not be required):`, err);
    }
  }

  async send(message: string): Promise<void> {
    await this.gateway.request('chat.send', {
      sessionKey: this.sessionKey,
      message,
      idempotencyKey: crypto.randomUUID(),
    });
  }

  setDeltaHandler(handler: DeltaHandler): void {
    this.onDelta = handler;
  }

  setCompleteHandler(handler: CompleteHandler): void {
    this.onComplete = handler;
  }

  private handleAnyEvent = (payload: Record<string, unknown>): void => {
    const eventName = payload._event as string;

    // Events that carry incremental text deltas
    const deltaEvents = new Set([
      'chat.delta', 'streaming.delta',
    ]);

    // Events that signal the message is complete (may contain full text, but we already have it from deltas)
    const completionEvents = new Set([
      'chat.final', 'chat.complete', 'streaming.complete',
    ]);

    // Events that carry a full message (not a delta) — only process if we haven't been streaming
    const fullMessageEvents = new Set([
      'session.message', 'chat.message', 'agent.message', 'message', 'chat',
    ]);

    const toolEvents = new Set(['session.tool']);

    const allChatEvents = new Set([
      ...deltaEvents, ...completionEvents, ...fullMessageEvents, ...toolEvents,
    ]);

    if (!allChatEvents.has(eventName)) return;

    // Deduplicate by seq
    const seq = payload.seq as string | undefined;
    if (seq) {
      if (this.seenSeqs.has(seq)) return;
      this.seenSeqs.add(seq);
      if (this.seenSeqs.size > 2000) {
        const first = this.seenSeqs.values().next().value;
        if (first) this.seenSeqs.delete(first);
      }
    }

    console.log(`[XO Chat] Processing ${eventName}:`, JSON.stringify(payload).slice(0, 500));

    const text = this.deepExtractText(payload);
    const role = (payload.role as string) ?? '';
    const stopReason = payload.stopReason ?? payload.stop_reason ?? payload.done ?? payload.final;

    if (deltaEvents.has(eventName)) {
      if (text && role !== 'user') {
        const newContent = this.extractIncrementalContent(text);
        if (newContent) {
          this.onDelta?.({ kind: 'text', content: newContent });
          this.resetIdleTimer();
        }
      }
    } else if (fullMessageEvents.has(eventName)) {
      // Full message event — only use if we haven't started streaming yet
      if (text && role !== 'user' && !this.hasReceivedDelta) {
        const newContent = this.extractIncrementalContent(text);
        if (newContent) {
          this.onDelta?.({ kind: 'text', content: newContent });
          this.resetIdleTimer();
        }
      }
    }

    // Track delta events (suppresses full-message processing to avoid duplicates)
    if (deltaEvents.has(eventName) && text) {
      this.hasReceivedDelta = true;
    }
    // Track any text emission (enables idle timer auto-finalization)
    if ((deltaEvents.has(eventName) || fullMessageEvents.has(eventName)) && text) {
      this.hasReceivedAnyText = true;
    }

    // Handle tool events
    if (toolEvents.has(eventName)) {
      const toolName = (payload.name as string) ?? (payload.tool as string) ?? 'tool';
      this.onDelta?.({
        kind: 'activity',
        content: text || JSON.stringify(payload),
        toolName,
      });
    }

    if ((stopReason || completionEvents.has(eventName)) && !this.isFinalized) {
      this.completeResponse();
    }
  };

  /** Reset the idle timer — auto-finalizes if no new deltas arrive within the timeout */
  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.hasReceivedAnyText && !this.isFinalized) {
        console.log(`[XO Chat] Idle timeout — auto-finalizing response`);
        this.completeResponse();
      }
    }, ChatService.IDLE_TIMEOUT_MS);
  }

  /** Finalize the current response and reset state for the next one */
  private completeResponse(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.isFinalized = true;
    this.onComplete?.(null);
    this.hasReceivedDelta = false;
    this.hasReceivedAnyText = false;
    this.isFinalized = false;
    this.accumulatedText = '';
  }

  /**
   * Detect whether the incoming text is accumulated (full text so far)
   * or a true incremental delta. If accumulated, return only the new portion.
   *
   * Pattern: if the new text starts with what we've already seen,
   * it's accumulated — extract only the suffix we haven't emitted yet.
   */
  private extractIncrementalContent(text: string): string {
    if (!this.accumulatedText) {
      this.accumulatedText = text;
      if (isDebug()) console.log(`[XO Debug] extractIncremental: first chunk (${text.length} chars)`);
      return text;
    }

    if (text.startsWith(this.accumulatedText)) {
      const newPart = text.slice(this.accumulatedText.length);
      if (isDebug()) console.log(`[XO Debug] extractIncremental: accumulated text detected, new part="${newPart.slice(0, 80)}"`);
      this.accumulatedText = text;
      return newPart;
    }

    if (this.accumulatedText.startsWith(text)) {
      if (isDebug()) console.log(`[XO Debug] extractIncremental: subset/duplicate, skipping`);
      return '';
    }

    // True incremental delta — append and return as-is
    if (isDebug()) console.log(`[XO Debug] extractIncremental: true delta="${text.slice(0, 80)}"`);
    this.accumulatedText += text;
    return text;
  }

  /** Recursively extract text from any payload shape */
  private deepExtractText(obj: unknown, depth = 0): string {
    if (depth > 10) return '';
    if (typeof obj === 'string') return obj;
    if (obj == null || typeof obj !== 'object') return '';

    if (Array.isArray(obj)) {
      return obj.map((item) => this.deepExtractText(item, depth + 1)).join('');
    }

    const o = obj as Record<string, unknown>;

    // Skip internal fields
    if ('_event' in o) {
      const clone = { ...o };
      delete clone._event;
      return this.deepExtractText(clone, depth);
    }

    // Try known text fields — delta/chunk first (incremental), then full-text fields
    for (const key of ['delta', 'chunk', 'text', 'content', 'message', 'data', 'body']) {
      if (key in o && o[key] != null) {
        const val = this.deepExtractText(o[key], depth + 1);
        if (val) {
          if (isDebug() && depth <= 1) {
            console.log(`[XO Debug] deepExtractText selected key="${key}" from keys=[${Object.keys(o).join(',')}]`);
          }
          return val;
        }
      }
    }

    return '';
  }

  destroy(): void {
    this.gateway.off('event:*', this.handleAnyEvent);
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.seenSeqs.clear();
    this.hasReceivedDelta = false;
    this.hasReceivedAnyText = false;
    this.isFinalized = false;
    this.accumulatedText = '';
    this.onDelta = null;
    this.onComplete = null;
  }
}
