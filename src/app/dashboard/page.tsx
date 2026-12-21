'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  Mail,
  Calendar,
  Trophy,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Ban,
  ArrowRight,
  Zap,
  MessageSquare,
  MessageCircle,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { LoadingSpinner } from '@/components/LoadingSpinner';
import { WinnerChat, type ChatThreadSummary } from '@/components/WinnerChat';
import {
  DiscordGateModal,
  DiscordStatusBadge,
  useDiscordStatus,
  type DiscordStatus,
} from '@/components/DiscordGate';
import { cn, formatDate } from '@/lib/utils';

export default function DashboardPage() {
  const router = useRouter();
  const { user, participations, loading, refresh } = useAuth();
  const {
    status: discordStatus,
    setStatus: setDiscordStatus,
  } = useDiscordStatus(user?.id);
  const [discordModalOpen, setDiscordModalOpen] = useState(false);
  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [selectedGiveawayId, setSelectedGiveawayId] = useState<string | null>(null);
  const chatSectionRef = useRef<HTMLDivElement | null>(null);

  const loadThreads = useCallback(async () => {
    try {
      const res = await fetch('/api/chat/threads', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const next: ChatThreadSummary[] = Array.isArray(data.threads) ? data.threads : [];
      setThreads(next);
      setSelectedGiveawayId((prev) =>
        prev && next.some((t) => t.giveawayId === prev) ? prev : next[0]?.giveawayId ?? null
      );
    } catch {
      // ignore transient errors
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (user) {
      void loadThreads();
    }
  }, [user, loadThreads]);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login?next=/dashboard');
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return <LoadingSpinner label="Loading your dashboard..." />;
  }

  const winsCount = participations.filter((p) => p.isWinner).length;
  const activeEntries = participations.filter((p) => p.giveawayStatus === 'active').length;
  const activeThread = threads.find((t) => t.giveawayId === selectedGiveawayId) ?? threads[0] ?? null;

  const openChatForGiveaway = (giveawayId: string) => {
    setSelectedGiveawayId(giveawayId);
    window.setTimeout(() => {
      chatSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-mono uppercase tracking-[0.2em] text-neon-cyan">
            Player Dashboard
          </span>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-extrabold text-white">
            Welcome, <span className="neon-text">{user.username}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Track your active giveaway entries, account details, and win history.
          </p>
        </div>
        <div className="flex gap-2.5">
          {user.role === 'admin' && (
            <Link href="/admin" className="ghost-btn text-sm">
              <ShieldCheck className="w-4 h-4 text-fuchsia-400" />
              Admin Panel
            </Link>
          )}
          <Link href="/" className="neon-btn !py-2.5 !px-5 text-sm">
            <Zap className="w-4 h-4" />
            Open Wheel
          </Link>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-card p-5">
          <div className="text-xs font-mono uppercase text-slate-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-neon-purple" /> Total Entries
          </div>
          <div className="mt-2 font-display text-3xl font-extrabold text-white">
            {participations.length}
          </div>
        </div>
        <div className="glass-card p-5">
          <div className="text-xs font-mono uppercase text-slate-400 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-neon-cyan" /> Active Giveaways
          </div>
          <div className="mt-2 font-display text-3xl font-extrabold text-white">
            {activeEntries}
          </div>
        </div>
        <div className="glass-card p-5">
          <div className="text-xs font-mono uppercase text-slate-400 flex items-center gap-1.5">
            <Trophy className="w-4 h-4 text-amber-300" /> Total Wins
          </div>
          <div className="mt-2 font-display text-3xl font-extrabold text-amber-300">
            {winsCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Account Card */}
        <div className="glass-card p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <User className="w-5 h-5 text-neon-purple" /> Account Profile
          </h2>
          <div className="space-y-3 text-sm">
            <div className="rounded-xl bg-void/60 border border-white/10 p-3">
              <div className="text-[11px] font-mono text-slate-500 uppercase">User ID</div>
              <div className="mt-0.5 font-mono text-xs text-slate-200 break-all">{user.id}</div>
            </div>
            <div className="rounded-xl bg-void/60 border border-white/10 p-3">
              <div className="text-[11px] font-mono text-slate-500 uppercase flex items-center gap-1">
                <Mail className="w-3 h-3" /> Email
              </div>
              <div className="mt-0.5 text-slate-100">{user.email}</div>
            </div>
            <div className="rounded-xl bg-void/60 border border-white/10 p-3">
              <div className="text-[11px] font-mono text-slate-500 uppercase flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Registered On
              </div>
              <div className="mt-0.5 text-slate-200">
                {user.createdAt ? formatDate(user.createdAt) : '—'}
              </div>
            </div>
            <div className="rounded-xl bg-void/60 border border-white/10 p-3 flex items-center justify-between">
              <span className="text-xs font-mono text-slate-500 uppercase">Role</span>
              <span className="text-xs font-mono uppercase px-2.5 py-0.5 rounded-full border border-neon-purple/40 bg-neon-purple/15 text-purple-200">
                {user.role}
              </span>
            </div>
            <div className="rounded-xl bg-void/60 border border-white/10 p-3 space-y-2">
              <div className="text-[11px] font-mono text-slate-500 uppercase flex items-center gap-1">
                <MessageCircle className="w-3 h-3" /> Discord Access
              </div>
              {discordStatus ? (
                <DiscordStatusBadge status={discordStatus} />
              ) : (
                <span className="text-xs text-slate-400">Loading…</span>
              )}
              <button
                type="button"
                onClick={() => setDiscordModalOpen(true)}
                className="w-full rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs text-indigo-200 hover:bg-indigo-500/25 transition-colors"
              >
                {discordStatus?.verified ? 'Manage Discord' : 'Join & verify Discord'}
              </button>
            </div>
          </div>
        </div>

        {/* Participation History */}
        <div className="lg:col-span-2 glass-card p-6">
          <h2 className="font-display text-lg font-bold text-white mb-4 flex items-center gap-2">
            <Trophy className="w-5 h-5 text-neon-cyan" /> Participation History
          </h2>

          {participations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 bg-void/40 p-10 text-center">
              <p className="text-slate-300 font-medium">You haven&apos;t joined any giveaways yet.</p>
              <p className="text-xs text-slate-500 mt-1">
                Head back to the homepage wheel and claim your slot before the timer hits zero!
              </p>
              <Link href="/" className="neon-btn mt-5 text-sm !py-2.5 !px-5">
                Join Active Giveaway <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {participations.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-white/10 bg-void/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display font-bold text-white">{p.giveawayTitle}</h3>
                      {p.isWinner && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-mono text-amber-300">
                          <Trophy className="w-3 h-3" /> WINNER!
                        </span>
                      )}
                      {p.status === 'eligible' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-mono text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" /> Eligible
                        </span>
                      )}
                      {p.status === 'flagged' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-mono text-amber-300">
                          <AlertTriangle className="w-3 h-3" /> Under Review
                        </span>
                      )}
                      {p.status === 'disqualified' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-red-400/35 bg-red-500/10 px-2.5 py-0.5 text-[11px] font-mono text-red-300">
                          <Ban className="w-3 h-3" /> Disqualified
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Joined {formatDate(p.joinedAt)} • Giveaway{' '}
                      <span className="uppercase font-mono text-slate-300">{p.giveawayStatus}</span>
                      {p.winnerUsername && !p.isWinner && (
                        <> • Winner: <span className="text-slate-200">{p.winnerUsername}</span></>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {p.isWinner && (
                      <button
                        type="button"
                        onClick={() => openChatForGiveaway(p.giveawayId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-neon-cyan/45 bg-neon-cyan/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-neon-cyan/25 transition-colors"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Chat with Admin
                      </button>
                    )}
                    <Link href="/" className="text-xs font-mono text-neon-cyan hover:underline shrink-0">
                      View Wheel →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Winner <-> Admin Private Chat (shown only to winners) */}
      {threads.length > 0 && activeThread && (
        <div ref={chatSectionRef} id="winner-chat" className="glass-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-neon-cyan" />
                Winner Claim Chat
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Contact the administrator directly to claim your KLAR.GG key prize.
              </p>
            </div>
            {threads.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {threads.map((t) => (
                  <button
                    key={t.giveawayId}
                    type="button"
                    onClick={() => setSelectedGiveawayId(t.giveawayId)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium border transition-colors',
                      activeThread.giveawayId === t.giveawayId
                        ? 'border-neon-purple bg-neon-purple/20 text-white'
                        : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                    )}
                  >
                    {t.giveawayTitle}
                    {t.unreadCount > 0 && (
                      <span className="rounded-full bg-rose-500 text-white text-[10px] px-1.5 font-mono">
                        {t.unreadCount}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <WinnerChat
            giveawayId={activeThread.giveawayId}
            giveawayTitle={activeThread.giveawayTitle}
            winnerUsername={activeThread.winnerUsername}
            prizeDetails={activeThread.prizeDetails}
            viewerRole="winner"
            onMessagesRead={() => void loadThreads()}
          />
        </div>
      )}

      <DiscordGateModal
        open={discordModalOpen}
        status={discordStatus}
        onClose={() => setDiscordModalOpen(false)}
        onVerified={(next: DiscordStatus) => {
          setDiscordStatus(next);
          setDiscordModalOpen(false);
        }}
      />
    </div>
  );
}
