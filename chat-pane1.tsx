import { MessageList } from './message-list';
import { ChatInput } from './chat-input';
import { TokenUsageBar } from './token-usage-bar';
import { ApprovalBanner } from '../approvals/approval-banner';
import { useConnectionStore } from '../../stores/connection-store';
import { MessageSquare } from 'lucide-react';

export function ChatPane() {
  const isConnected = useConnectionStore((s) => s.state === 'connected');

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg-primary)]">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[var(--color-border)]">
        <MessageSquare size={15} className="text-[var(--color-text-muted)]" />
        <span className="text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider">
          Chat
        </span>
      </div>

      {/* Approval Banner */}
      <ApprovalBanner />

      {/* Messages */}
      <MessageList />

      {/* Input */}
      <div className="border-t border-[var(--color-border)]">
        <TokenUsageBar />
        <ChatInput disabled={!isConnected} />
      </div>
    </div>
  );
}
