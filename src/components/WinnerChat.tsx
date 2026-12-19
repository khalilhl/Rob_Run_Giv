'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Send,
  ShieldCheck,
  Trophy,
  MessageSquare,
  Check,
  CheckCheck,
  RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn, formatDate } from '@/lib/utils';

export interface ChatThreadSummary {
  giveawayId: string;
  giveawayTitle: string;
  prizeDetails: string;
  winnerId: string;
  winnerUsername: string;
  winnerEmail?: string;
  finishedAt: string;
  messageCount: number;
  unreadCount: number;
  lastMessage: {
    body: string;
    senderRole: 'admin' | 'winner';
    senderUsername: string;
    createdAt: string;
  } | null;
}

interface ChatMessageItem {
  id: string;
  senderId: string;
  senderUsername: string;
  senderRole: 'admin' | 'winner';
  body: string;
  readByWinner: boolean;
  readByAdmin: boolean;
  createdAt: string;
}

interface WinnerChatProps {
  giveawayId: string;
  giveawayTitle: string;
  winnerUsername: string;
  prizeDetails?: string;
  viewerRole: 'admin' | 'winner';
  onMessagesRead?: () => void;
}

export function WinnerChat({
  giveawayId,
  giveawayTitle,
  winnerUsername,
  prizeDetails,
  viewerRole,
  onMessagesRead,
}: WinnerChatProps) {
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef<number>(0);
  const onMessagesReadRef = useRef<(() => void) | undefined>(onMessagesRead);

  useEffect(() => {
    onMessagesReadRef.current = onMessagesRead;
  }, [onMessagesRead]);

  const loadMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch(`/api/chat/${giveawayId}`, { cache: 'no-store' });
        const data = await res.json();
        if (!res.ok) {
          if (!silent) setError(data.error || 'Could not load messages.');
          return;
        }
        setError('');
        const next: ChatMessageItem[] = Array.isArray(data.messages) ? data.messages : [];
        const hasNewMessages = next.length > prevCountRef.current;
        setMessages(next);
        // Only notify parent to refresh thread list when unread messages were actually cleared
        if ((data.markedReadCount ?? 0) > 0 || (silent && hasNewMessages)) {
          onMessagesReadRef.current?.();
        }
      } catch {
        if (!silent) setError('Network error while loading messages.');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [giveawayId]
  );

  useEffect(() => {
    prevCountRef.current = 0;
    setMessages([]);
    void loadMessages(false);
  }, [giveawayId, loadMessages]);

  // Poll every 6 seconds while the tab is visible
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) {
        void loadMessages(true);
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [loadMessages]);

  // Auto-scroll when new messages arrive
  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: prevCountRef.current === 0 ? 'auto' : 'smooth' });
      prevCountRef.current = messages.length;
    }
  }, [messages.length]);

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    setSending(true);
    try {
      const res = await fetch(`/api/chat/${giveawayId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to send message.');
        return;
      }

      setDraft('');
      if (data.message) {
        setMessages((prev) => [...prev, data.message as ChatMessageItem]);
      } else {
        await loadMessages(true);
      }
      onMessagesReadRef.current?.();
    } catch {
      toast.error('Network error while sending message.');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="flex flex-col h-[520px] rounded-2xl border border-white/10 bg-void/70 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-white/10 bg-cosmic/80 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <MessageSquare className="w-4 h-4 text-neon-cyan shrink-0" />
            <h3 className="font-display font-bold text-sm sm:text-base text-white truncate">
              {giveawayTitle}
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[10px] font-mono text-amber-300">
              <Trophy className="w-3 h-3" /> {winnerUsername}
            </span>
          </div>
          {prizeDetails && (
            <p className="mt-0.5 text-[11px] text-slate-400 truncate">{prizeDetails}</p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void loadMessages(true)}
          className="p-2 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white hover:border-neon-cyan/40 transition-colors shrink-0"
          title="Refresh messages"
          aria-label="Refresh messages"
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Private notice */}
      <div className="px-4 py-2 bg-emerald-500/5 border-b border-emerald-400/15 text-[11px] text-emerald-200/80 flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        Private prize delivery chat — visible only to the verified winner and administrators.
      </div>

      {/* Message List */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {loading ? (
          <div className="h-full flex items-center justify-center text-xs font-mono text-slate-400">
            Loading conversation…
          </div>
        ) : error ? (
          <div className="h-full flex items-center justify-center text-xs text-rose-300 text-center px-4">
            {error}
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-2">
            <MessageSquare className="w-9 h-9 text-slate-600" />
            <p className="text-sm font-medium text-slate-300">No messages yet</p>
            <p className="text-xs text-slate-500 max-w-xs">
              {viewerRole === 'admin'
                ? `Send a message to ${winnerUsername} to coordinate their Roblox Run account delivery.`
                : 'Congratulations on winning! Send a message here to coordinate prize delivery with the admin team.'}
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.senderRole === viewerRole;
            const readByOther =
              msg.senderRole === 'admin' ? msg.readByWinner : msg.readByAdmin;

            return (
              <div
                key={msg.id}
                className={cn('flex flex-col', isMine ? 'items-end' : 'items-start')}
              >
                <div className="flex items-center gap-1.5 mb-1 px-1 text-[10px] font-mono text-slate-400">
                  {msg.senderRole === 'admin' ? (
                    <span className="inline-flex items-center gap-1 text-fuchsia-300 font-semibold">
                      <ShieldCheck className="w-3 h-3" /> {msg.senderUsername} (Admin)
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                      <Trophy className="w-3 h-3" /> {msg.senderUsername} (Winner)
                    </span>
                  )}
                  <span>• {formatDate(msg.createdAt)}</span>
                </div>

                <div
                  className={cn(
                    'max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words',
                    isMine
                      ? 'bg-gradient-to-br from-neon-purple/85 via-indigo-600/85 to-neon-cyan/80 text-white rounded-br-sm shadow-[0_6px_20px_-6px_rgba(168,85,247,0.55)]'
                      : 'bg-cosmic border border-white/10 text-slate-100 rounded-bl-sm'
                  )}
                >
                  {msg.body}
                </div>

                {isMine && (
                  <div className="mt-1 px-1 flex items-center gap-1 text-[10px] text-slate-500">
                    {readByOther ? (
                      <>
                        <CheckCheck className="w-3 h-3 text-neon-cyan" /> Seen
                      </>
                    ) : (
                      <>
                        <Check className="w-3 h-3" /> Sent
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="p-3 border-t border-white/10 bg-cosmic/75 flex items-end gap-2.5"
      >
        <textarea
          rows={1}
          maxLength={1000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            viewerRole === 'admin'
              ? `Message ${winnerUsername}… (Enter to send)`
              : 'Message the admin to claim your prize… (Enter to send)'
          }
          className="gaming-input !py-2.5 !px-3.5 resize-none max-h-28 text-sm flex-1"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="neon-btn !py-2.5 !px-4 !text-sm shrink-0"
          aria-label="Send message"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{sending ? 'Sending…' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
}
