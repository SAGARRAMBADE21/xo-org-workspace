"use client"

import type { OpenClawGatewayClient } from '../protocol/gateway-client';
import type { ChatDelta, TokenUsage } from '@/types/openclaw';

export type DeltaHandler = (delta: ChatDelta) => void;
export type CompleteHandler = (usage: TokenUsage | null) => void;

const isDebug = () => typeof localStorage !== 'undefined' && localStorage.getItem('xo-debug') === '1';

/**
 * Strip the gateway's user-echo preamble. For Coder-proxied Openclaw
 * sessions the first event of a turn looks like:
 *   `<user prompt> Sender (untrusted metadata): ```json {...}```
 *    [Tue 2026-04-14 19:58 UTC] <user prompt again>Y`
 * and later events omit that preamble and just stream the growing reply.
 * If we don't strip the preamble up-front, `extractIncrementalContent`
 * fails to recognise later events as cumulative continuations and
 * appends each new snapshot verbatim — producing the cascading
 * duplication users keep reporting.
 */
export function stripEchoPreamble(text: string, userMessage: string): string {
  if (!text) return text;
  let out = text;

  // 1. Find the LAST timestamp marker like "[Tue 2026-04-14 19:58 UTC]" and
  //    drop everything up to (and including) it.
  const tsRegex = /\[\S+\s+\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?\s+\S+\]/g;
  let lastEnd = -1;
  for (const m of out.matchAll(tsRegex)) {
    if (m.index !== undefined) lastEnd = m.index + m[0].length;
  }
  if (lastEnd >= 0) {
    out = out.slice(lastEnd);
  } else {
    // No timestamp — try to drop the Sender metadata block alone.
    const senderIdx = out.indexOf('Sender (untrusted metadata)');
    if (senderIdx >= 0) {
      const afterSender = out.slice(senderIdx);
      const fenceEnd = afterSender.match(/```[\s\S]*?```/);
      if (fenceEnd && fenceEnd.index !== undefined) {
        out = afterSender.slice(fenceEnd.index + fenceEnd[0].length);
      }
    }
  }

  // 2. Trim leading whitespace.
  out = out.replace(/^\s+/, '');

  // 3. Strip the leading user-message echo (whitespace-collapsed, case-insensitive).
  if (userMessage) {
    const collapsed = (s: string) => s.replace(/\s+/g, ' ').trim();
    const target = collapsed(userMessage);
    if (target) {
      const head = collapsed(out.slice(0, target.length * 2 + 4));
      if (head.toLowerCase().startsWith(target.toLowerCase())) {
        let i = 0, j = 0;
        while (i < out.length && j < target.length) {
          const a = out[i], b = target[j];
          if (/\s/.test(a) && /\s/.test(b)) {
            while (i < out.length && /\s/.test(out[i])) i++;
            while (j < target.length && /\s/.test(target[j])) j++;
          } else if (a.toLowerCase() === b.toLowerCase()) {
            i++; j++;
          } else {
            break;
          }
        }
        if (j >= target.length) out = out.slice(i).replace(/^\s+/, '');
      }
    }
  }

  // 4. Drop gateway directives like `[[reply_to_current]]` at the start.
  out = out.replace(/^\s*\[\[[^\]]+\]\]\s*/, '');

  return out;
}

export class ChatService {
  private onDelta: DeltaHandler | null = null;
  private onComplete: CompleteHandler | null = null;
  private sessionKey: string;
  private preferredKey: string | null;
  private lastUserMessage = '';
  private seenSeqs = new Set<string>();
  private hasReceivedDelta = false;
  private hasReceivedAnyText = false;
  private isFinalized = false;
  private accumulatedText = '';
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private static readonly IDLE_TIMEOUT_MS = 5000;

  constructor(private gateway: OpenClawGatewayClient, preferredKey: string | null = null) {
    this.preferredKey = preferredKey;
    this.sessionKey = preferredKey ?? crypto.randomUUID();
    this.gateway.on('event:*', this.handleAnyEvent);
  }

  async init(): Promise<void> {
    try {
      await this.gateway.request('sessions.messages.subscribe', { sessionKey: this.sessionKey });
    } catch {
      try {
        await this.gateway.request('sessions.messages.subscribe', { key: this.sessionKey });
      } catch { /* subscribe may not be required */ }
    }
  }

  /** Clear per-turn state so the next send starts clean. */
  private reset(): void {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.seenSeqs.clear();
    this.hasReceivedDelta = false;
    this.hasReceivedAnyText = false;
    this.isFinalized = false;
    this.accumulatedText = '';
  }

  async send(message: string): Promise<void> {
    this.reset();
    this.lastUserMessage = message;

    // Re-subscribe each turn. Some gateways drop the per-session subscribe
    // binding after a completed turn, which was why users had to hard-reload
    // the browser to get follow-up replies.
    try {
      await this.gateway.request('sessions.messages.subscribe', { sessionKey: this.sessionKey });
    } catch {
      try { await this.gateway.request('sessions.messages.subscribe', { key: this.sessionKey }); }
      catch { /* subscribe may not be required */ }
    }

    const idempotencyKey = crypto.randomUUID();
    try {
      await this.gateway.request('chat.send', {
        sessionKey: this.sessionKey,
        message,
        idempotencyKey,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/sessionKey|must have required property|unexpected property|invalid.*params/i.test(msg)) {
        await this.gateway.request('chat.send', {
          key: this.sessionKey,
          message,
          idempotencyKey,
        });
      } else {
        throw err;
      }
    }
  }

  setDeltaHandler(handler: DeltaHandler): void { this.onDelta = handler; }
  setCompleteHandler(handler: CompleteHandler): void { this.onComplete = handler; }
  getSessionKey(): string { return this.sessionKey; }

  private handleAnyEvent = (payload: Record<string, unknown>): void => {
    const eventName = payload._event as string;

    const deltaEvents = new Set(['chat.delta', 'streaming.delta']);
    const completionEvents = new Set(['chat.final', 'chat.complete', 'streaming.complete']);
    const fullMessageEvents = new Set(['session.message', 'chat.message', 'agent.message', 'message', 'chat']);
    const toolEvents = new Set(['session.tool']);

    const allChatEvents = new Set([...deltaEvents, ...completionEvents, ...fullMessageEvents, ...toolEvents]);
    if (!allChatEvents.has(eventName)) return;

    const seq = payload.seq as string | undefined;
    if (seq) {
      if (this.seenSeqs.has(seq)) return;
      this.seenSeqs.add(seq);
      if (this.seenSeqs.size > 2000) {
        const first = this.seenSeqs.values().next().value;
        if (first) this.seenSeqs.delete(first);
      }
    }

    const rawText = this.deepExtractText(payload);
    const role = (payload.role as string) ?? '';
    const stopReason = payload.stopReason ?? payload.stop_reason ?? payload.done ?? payload.final;

    if (role === 'user') return;

    // *** Key fix: strip the preamble BEFORE reconciliation. Events after
    // the first drop the preamble, so without this strip the first event's
    // preamble pollutes `accumulatedText` and subsequent snapshots fail to
    // match as cumulative continuations.
    const text = rawText ? stripEchoPreamble(rawText, this.lastUserMessage) : '';

    if (deltaEvents.has(eventName)) {
      if (text) {
        const newContent = this.extractIncrementalContent(text);
        if (newContent) {
          this.onDelta?.({ kind: 'text', content: newContent });
          this.resetIdleTimer();
        }
      }
    } else if (fullMessageEvents.has(eventName)) {
      if (text && !this.hasReceivedDelta) {
        const newContent = this.extractIncrementalContent(text);
        if (newContent) {
          this.onDelta?.({ kind: 'text', content: newContent });
          this.resetIdleTimer();
        }
      }
    }

    if (deltaEvents.has(eventName) && text) this.hasReceivedDelta = true;
    if ((deltaEvents.has(eventName) || fullMessageEvents.has(eventName)) && text) this.hasReceivedAnyText = true;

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

  private resetIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      if (this.hasReceivedAnyText && !this.isFinalized) {
        if (isDebug()) console.log('[XO Chat] Idle timeout — auto-finalizing response');
        this.completeResponse();
      }
    }, ChatService.IDLE_TIMEOUT_MS);
  }

  private completeResponse(): void {
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.isFinalized = true;
    this.onComplete?.(null);
    this.hasReceivedDelta = false;
    this.hasReceivedAnyText = false;
    this.isFinalized = false;
    this.accumulatedText = '';
    this.seenSeqs.clear();
  }

  private extractIncrementalContent(text: string): string {
    if (!this.accumulatedText) {
      this.accumulatedText = text;
      return text;
    }

    if (text === this.accumulatedText) return '';

    if (text.startsWith(this.accumulatedText)) {
      const newPart = text.slice(this.accumulatedText.length);
      this.accumulatedText = text;
      return newPart;
    }

    if (this.accumulatedText.startsWith(text)) return '';

    // Tail-overlap rescue: if a substantial tail of `accumulated` is a
    // prefix of `text`, treat as a continuation with misaligned chunk
    // boundaries — emit only the unseen suffix.
    const minOverlap = Math.min(this.accumulatedText.length, text.length, 256);
    for (let k = minOverlap; k >= 8; k--) {
      const tail = this.accumulatedText.slice(this.accumulatedText.length - k);
      if (text.startsWith(tail)) {
        const newPart = text.slice(k);
        this.accumulatedText += newPart;
        return newPart;
      }
    }

    // No overlap — the new snapshot is unrelated to what we showed. Replace
    // accumulated rather than append so we don't build up cascading duplicates.
    this.accumulatedText = text;
    return text;
  }

  private deepExtractText(obj: unknown, depth = 0): string {
    if (depth > 10) return '';
    if (typeof obj === 'string') return obj;
    if (obj == null || typeof obj !== 'object') return '';

    if (Array.isArray(obj)) {
      return obj.map((item) => this.deepExtractText(item, depth + 1)).join('');
    }

    const o = obj as Record<string, unknown>;

    if ('_event' in o) {
      const clone = { ...o };
      delete clone._event;
      return this.deepExtractText(clone, depth);
    }

    for (const key of ['delta', 'chunk', 'text', 'content', 'message', 'data', 'body']) {
      if (key in o && o[key] != null) {
        const val = this.deepExtractText(o[key], depth + 1);
        if (val) return val;
      }
    }

    return '';
  }

  destroy(): void {
    this.gateway.off('event:*', this.handleAnyEvent);
    if (this.idleTimer) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.seenSeqs.clear();
    this.hasReceivedDelta = false;
    this.hasReceivedAnyText = false;
    this.isFinalized = false;
    this.accumulatedText = '';
    this.lastUserMessage = '';
    this.onDelta = null;
    this.onComplete = null;
  }
}
