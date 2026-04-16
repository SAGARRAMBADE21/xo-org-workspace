"use client"

import type { OpenClawGatewayClient } from '../protocol/gateway-client';
import type { ApprovalRequest, ApprovalDecision } from '@/types/openclaw';

export type ApprovalRequestHandler = (request: ApprovalRequest) => void;

export class ApprovalService {
  private onRequest: ApprovalRequestHandler | null = null;

  constructor(private gateway: OpenClawGatewayClient) {
    this.gateway.on('event:approval.request', this.handleRequest);
  }

  async approve(requestId: string): Promise<void> {
    await this.gateway.request('approval.respond', {
      requestId,
      decision: 'approved' as ApprovalDecision,
    });
  }

  async reject(requestId: string): Promise<void> {
    await this.gateway.request('approval.respond', {
      requestId,
      decision: 'rejected' as ApprovalDecision,
    });
  }

  setRequestHandler(handler: ApprovalRequestHandler): void {
    this.onRequest = handler;
  }

  private handleRequest = (payload: Record<string, unknown>): void => {
    const request: ApprovalRequest = {
      id: payload.id as string,
      action: payload.action as string,
      description: payload.description as string,
      riskLevel: (payload.riskLevel as 'low' | 'medium' | 'high') ?? 'medium',
      details: (payload.details as Record<string, unknown>) ?? {},
      timestamp: Date.now(),
    };
    this.onRequest?.(request);
  };

  destroy(): void {
    this.gateway.off('event:approval.request', this.handleRequest);
    this.onRequest = null;
  }
}
