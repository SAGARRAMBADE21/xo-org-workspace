import { useState, useRef, useCallback } from 'react';
import { Send } from 'lucide-react';
import { useChat } from '../../hooks/use-chat';
import { Button } from '../ui/button';

interface ChatInputProps {
  disabled?: boolean;
}

export function ChatInput({ disabled }: ChatInputProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { sendMessage, isStreaming } = useChat();

  const handleSend = useCallback(async () => {
    if (!value.trim() || isStreaming) return;
    const msg = value;
    setValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    await sendMessage(msg);
  }, [value, isStreaming, sendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setValue(e.target.value);
    // Auto-resize
    const ta = e.target;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
  };

  return (
    <div className="flex items-end gap-2 p-3">
      <textarea
        ref={textareaRef}
        value={value}
        onChange={handleInput}
        onKeyDown={handleKeyDown}
        placeholder={
          disabled
            ? 'Connect to an agent to start chatting...'
            : 'Send a message... (Enter to send, Shift+Enter for new line)'
        }
        disabled={disabled || isStreaming}
        rows={1}
        className="flex-1 resize-none rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)]
          px-3.5 py-2.5 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)]
          focus:outline-none focus:border-[var(--color-border-focus)] focus:ring-1 focus:ring-[var(--color-border-focus)]
          disabled:opacity-50 transition-colors"
      />
      <Button
        size="icon"
        onClick={handleSend}
        disabled={disabled || isStreaming || !value.trim()}
        className="flex-shrink-0"
      >
        <Send size={16} />
      </Button>
    </div>
  );
}
