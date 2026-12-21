'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles,
  Users,
  ShieldCheck,
  Clock,
  Trophy,
  CheckCircle2,
  Lock,
  Search,
  X,
  UserPlus,
  Zap,
  Award,
  AlertTriangle,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { SpinningWheel, type WheelParticipant } from './SpinningWheel';
import { CountdownTimer } from './CountdownTimer';
import { WinnerModal, type WinnerInfo } from './WinnerModal';
import {
  DEFAULT_DISCORD_INVITE,
  DiscordGateModal,
  DiscordStatusBadge,
  useDiscordStatus,
  type DiscordStatus,
} from './DiscordGate';
import { useAuth } from './AuthProvider';
import { formatDate, getShortHash } from '@/lib/utils';
import type { SerializedGiveaway } from '@/lib/giveaway-service';

export interface RecentWinnerItem {
  id: string;
  title: string;
  prizeDetails: string;
  winnerUsername: string;
  finishedAt: string;
  eligibleCount: number;
  seedHash: string | null;
}

interface GiveawayClientProps {
  initialGiveaway: SerializedGiveaway | null;
  initialParticipants: WheelParticipant[];
  initialUserHasJoined: boolean;
  initialRecentWinners: RecentWinnerItem[];
  serverTimeIso: string;
  dbConfigMissing?: boolean;
}

export function GiveawayClient({
  initialGiveaway,
  initialParticipants,
  initialUserHasJoined,
  initialRecentWinners,
  serverTimeIso,
  dbConfigMissing = false,
}: GiveawayClientProps) {
  const router = useRouter();
  const { user, refresh: refreshAuth } = useAuth();
  const {
    status: discordStatus,
    setStatus: setDiscordStatus,
    refresh: refreshDiscord,
  } = useDiscordStatus(user?.id);

  const [giveaway, setGiveaway] = useState<SerializedGiveaway | null>(initialGiveaway);
  const [participants, setParticipants] = useState<WheelParticipant[]>(initialParticipants);
  const [hasJoined, setHasJoined] = useState<boolean>(initialUserHasJoined);
  const [recentWinners, setRecentWinners] = useState<RecentWinnerItem[]>(initialRecentWinners);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(
    () => new Date(serverTimeIso).getTime() - Date.now()
  );

  const [joining, setJoining] = useState(false);
  const [spinTrigger, setSpinTrigger] = useState(0);
  const [winnerModalOpen, setWinnerModalOpen] = useState(false);
  const [winnerRevealed, setWinnerRevealed] = useState(false);
  const [discordModalOpen, setDiscordModalOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');

  // Tracks which finished giveaway we already auto-spun for.
  const spunGiveawayRef = useRef<string | null>(null);

  const refreshLiveData = useCallback(async () => {
    try {
      const res = await fetch('/api/giveaways', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();

      if (data.serverTime) {
        setServerOffsetMs(new Date(data.serverTime).getTime() - Date.now());
      }

      const nextGiveaway: SerializedGiveaway | null = data.featuredGiveaway ?? null;
      setGiveaway(nextGiveaway);
      setParticipants(Array.isArray(data.participants) ? data.participants : []);
      setHasJoined(Boolean(data.userHasJoined));
      setRecentWinners(Array.isArray(data.recentWinners) ? data.recentWinners : []);
    } catch {
      // Silent retry on next poll
    }
  }, []);

  // Whenever the featured giveaway is finished with a server-selected winner,
  // spin the wheel first and only reveal the winner once the spin has landed.
  // This also runs on initial page load for an already-finished giveaway.
  useEffect(() => {
    if (!giveaway || giveaway.status !== 'finished' || !giveaway.winnerUsername) {
      setWinnerRevealed(false);
      if (!giveaway || giveaway.status !== 'finished') {
        spunGiveawayRef.current = null;
      }
      return;
    }
    if (spunGiveawayRef.current === giveaway.id) return;

    spunGiveawayRef.current = giveaway.id;
    setWinnerRevealed(false);
    setWinnerModalOpen(false);
    setSpinTrigger((n) => n + 1);
  }, [giveaway]);

  const handleSpinComplete = useCallback(() => {
    setWinnerRevealed(true);
    setWinnerModalOpen(true);
  }, []);

  // Poll every 12 seconds so new participants appear automatically on the wheel
  useEffect(() => {
    if (dbConfigMissing) return;
    const interval = window.setInterval(() => {
      void refreshLiveData();
    }, 12000);
    return () => window.clearInterval(interval);
  }, [dbConfigMissing, refreshLiveData]);

  // Also refresh join status when auth user changes
  useEffect(() => {
    if (!dbConfigMissing) {
      void refreshLiveData();
    }
  }, [user?.id, dbConfigMissing, refreshLiveData]);

  // Surface the result of the Discord OAuth redirect (?discord=joined / not_member / error).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const result = params.get('discord');
    if (!result) return;

    if (result === 'joined') {
      toast.success('Discord verified! You can now enter giveaways.');
      void refreshDiscord();
    } else if (result === 'not_member') {
      toast.error('You are not in our Discord server yet. Join it, then verify again.');
      setDiscordModalOpen(true);
      void refreshDiscord();
    } else if (result === 'manual') {
      toast.info('Join our Discord server, then confirm your membership to enter.');
      setDiscordModalOpen(true);
      void refreshDiscord();
    } else if (result === 'error') {
      toast.error('Discord verification failed. Please try again.');
      setDiscordModalOpen(true);
      void refreshDiscord();
    }

    params.delete('discord');
    const query = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
    );
  }, [refreshDiscord]);

  const handleJoin = async () => {
    if (!giveaway) {
      toast.error('There is no active giveaway right now.');
      return;
    }

    if (giveaway.status !== 'active') {
      toast.error('This giveaway has ended!');
      return;
    }

    if (!user) {
      toast.info('Please log in or create an account to join this giveaway.');
      router.push('/login?next=/');
      return;
    }

    if (hasJoined) {
      toast.warning('You have already joined this giveaway!');
      return;
    }

    if (user.role !== 'admin' && discordStatus && !discordStatus.verified) {
      toast.info('Join our Discord server to enter this giveaway.');
      setDiscordModalOpen(true);
      return;
    }

    setJoining(true);
    try {
      const res = await fetch(`/api/giveaways/${giveaway.id}/join`, {
        method: 'POST',
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.code === 'DISCORD_REQUIRED') {
          toast.error(data.error || 'Join our Discord server to enter this giveaway.');
          setDiscordModalOpen(true);
          void refreshDiscord();
          return;
        }
        if (data.error === 'You have already joined this giveaway!') {
          setHasJoined(true);
          toast.warning('You have already joined this giveaway!');
        } else if (data.error === 'This giveaway has ended!') {
          toast.error('This giveaway has ended!');
          await refreshLiveData();
        } else {
          toast.error(data.error || 'Could not join giveaway.');
        }
        return;
      }

      setHasJoined(true);
      toast.success(data.message || 'You are on the wheel! Good luck!');
      await Promise.all([refreshLiveData(), refreshAuth()]);
    } catch {
      toast.error('Network error while joining giveaway. Please try again.');
    } finally {
      setJoining(false);
    }
  };

  const handleCountdownExpire = useCallback(() => {
    // Ask server to atomically finalize & draw the winner
    window.setTimeout(() => {
      void refreshLiveData();
    }, 600);
  }, [refreshLiveData]);

  const winnerInfo: WinnerInfo | null = useMemo(() => {
    if (!giveaway || giveaway.status !== 'finished' || !giveaway.winnerUsername) return null;
    const entry = participants.find(
      (p) => p.username.toLowerCase() === giveaway.winnerUsername?.toLowerCase()
    );
    return {
      winnerUsername: giveaway.winnerUsername,
      giveawayTitle: giveaway.title,
      prizeDetails: giveaway.prizeDetails,
      eligibleCount: giveaway.drawAudit?.eligibleCount ?? participants.length,
      joinedAt: entry?.joinedAt ?? null,
      drawnAt: giveaway.drawAudit?.drawnAt ?? giveaway.finishedAt,
      seedHash: giveaway.drawAudit?.seedHash ?? null,
      algorithm: giveaway.drawAudit?.algorithm ?? null,
    };
  }, [giveaway, participants]);

  const filteredRoster = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter((p) => p.username.toLowerCase().includes(q));
  }, [participants, rosterSearch]);

  const isActive = giveaway?.status === 'active';

  return (
    <div className="relative">
      {/* Database Setup Notice (only shown if MONGODB_URI is not configured yet) */}
      {dbConfigMissing && (
        <div className="max-w-5xl mx-auto px-4 pt-6">
          <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 flex items-start gap-3 text-amber-100">
            <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold">MongoDB Atlas connection is not configured yet.</p>
              <p className="text-amber-200/80 mt-0.5">
                Copy <code className="font-mono bg-black/30 px-1.5 py-0.5 rounded">.env.example</code>{' '}
                to <code className="font-mono bg-black/30 px-1.5 py-0.5 rounded">.env.local</code>,
                set your <code className="font-mono bg-black/30 px-1.5 py-0.5 rounded">MONGODB_URI</code>,
                and run <code className="font-mono bg-black/30 px-1.5 py-0.5 rounded">npm run seed:admin</code>{' '}
                to launch your first 48-hour giveaway.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-16 sm:pt-14 sm:pb-24">
        <div className="text-center max-w-4xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="inline-flex items-center gap-2 rounded-full border border-neon-purple/40 bg-neon-purple/10 px-4 py-1.5 text-xs font-display font-semibold tracking-[0.2em] uppercase text-purple-200 mb-6"
          >
            <Sparkles className="w-3.5 h-3.5 text-neon-cyan" />
            Official 48-Hour KLAR.GG Key Giveaway
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.05 }}
            className="font-display text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-[1.05]"
          >
            <span className="neon-text">WIN A PAID KLAR.GG KEY FOR FREE!</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12 }}
            className="mt-5 text-base sm:text-lg text-slate-300 max-w-2xl mx-auto leading-relaxed"
          >
            {giveaway
              ? giveaway.description
              : 'Create a free account, claim your spot on the live spinning wheel, and compete to win paid KLAR.GG keys — 100% free. One verified entry per device.'}
          </motion.p>
        </div>

        {/* Main Giveaway Arena Grid */}
        <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left Panel: Countdown & Controls */}
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.55, delay: 0.15 }}
            className="lg:col-span-5 order-2 lg:order-1 space-y-5"
          >
            <div className="glass-card p-6 sm:p-7 space-y-6 relative overflow-hidden">
              <div
                aria-hidden
                className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-neon-purple/20 blur-3xl"
              />

              {/* Status + Title */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-mono tracking-[0.2em] uppercase text-slate-400">
                    Current Drop
                  </span>
                  <h2 className="mt-1 font-display text-xl sm:text-2xl font-bold text-white">
                    {giveaway ? giveaway.title : 'Next Giveaway Opening Soon'}
                  </h2>
                </div>
                {giveaway ? (
                  <span className={isActive ? 'status-pill-active shrink-0' : 'status-pill-finished shrink-0'}>
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActive ? 'bg-emerald-400 animate-pulse' : 'bg-fuchsia-400'
                      }`}
                    />
                    {isActive ? 'Active' : 'Finished'}
                  </span>
                ) : (
                  <span className="status-pill-finished shrink-0">Pending</span>
                )}
              </div>

              {giveaway && (
                <div className="rounded-xl border border-white/10 bg-void/50 px-4 py-3 text-sm text-slate-200 flex items-start gap-2.5">
                  <Award className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>{giveaway.prizeDetails}</span>
                </div>
              )}

              {/* Countdown */}
              <div>
                <div className="flex items-center justify-between text-xs font-mono text-slate-400 mb-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-neon-cyan" />
                    {isActive ? 'TIME REMAINING' : 'GIVEAWAY ENDED'}
                  </span>
                  {giveaway && <span>Ends {formatDate(giveaway.endDate)}</span>}
                </div>
                {giveaway ? (
                  <CountdownTimer
                    endDate={giveaway.endDate}
                    serverTimeOffsetMs={serverOffsetMs}
                    status={giveaway.status}
                    onExpire={handleCountdownExpire}
                  />
                ) : (
                  <CountdownTimer
                    endDate={new Date().toISOString()}
                    status="finished"
                  />
                )}
              </div>

              {/* Participant Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-white/10 bg-void/55 p-3.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-neon-purple" /> Participants
                  </div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-white tabular-nums">
                    {participants.length}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRosterOpen(true)}
                  className="rounded-xl border border-white/10 bg-void/55 p-3.5 text-left hover:border-neon-cyan/50 transition-colors"
                >
                  <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Search className="w-3.5 h-3.5 text-neon-cyan" /> Entry List
                  </div>
                  <div className="mt-1 text-sm font-semibold text-neon-cyan">
                    View all names →
                  </div>
                </button>
              </div>

              {/* Winner Banner: only revealed after the wheel spin has landed */}
              {giveaway?.status === 'finished' && giveaway.winnerUsername && winnerRevealed && (
                <button
                  type="button"
                  onClick={() => setWinnerModalOpen(true)}
                  className="w-full rounded-2xl border border-amber-400/45 bg-gradient-to-r from-amber-500/15 via-fuchsia-500/15 to-cyan-500/15 p-4 text-left hover:border-amber-300/70 transition-all"
                >
                  <div className="text-[11px] font-mono uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
                    <Trophy className="w-4 h-4" /> Official Winner Selected
                  </div>
                  <div className="mt-1 font-display text-2xl font-extrabold text-white">
                    {giveaway.winnerUsername}
                  </div>
                  <div className="mt-1 text-xs text-slate-300">
                    Click to view draw proof & replay spin
                  </div>
                </button>
              )}

              {/* Discord membership gate */}
              {user && user.role !== 'admin' && isActive && discordStatus && (
                discordStatus.verified ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/5 px-3 py-2">
                    <DiscordStatusBadge status={discordStatus} />
                    <button
                      type="button"
                      onClick={() => setDiscordModalOpen(true)}
                      className="text-[11px] text-slate-400 hover:text-white"
                    >
                      Manage
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-indigo-400/35 bg-indigo-500/10 p-4 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-indigo-200">
                      <MessageCircle className="w-4 h-4" /> Join our Discord to enter
                    </div>
                    <p className="text-xs text-slate-300">
                      Giveaway entries are reserved for members of our Discord server. Join it,
                      then verify your membership to unlock the join button.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={discordStatus.inviteUrl || DEFAULT_DISCORD_INVITE}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-xs text-indigo-200 hover:bg-indigo-500/25 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Join server
                      </a>
                      <button
                        type="button"
                        onClick={() => setDiscordModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-200 hover:bg-emerald-500/25 transition-colors"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {discordStatus.oauthEnabled ? 'Verify membership' : 'I joined'}
                      </button>
                    </div>
                  </div>
                )
              )}

              {/* Primary CTA */}
              <div className="space-y-3">
                {giveaway && isActive ? (
                  hasJoined ? (
                    <button
                      type="button"
                      onClick={() => toast.warning('You have already joined this giveaway!')}
                      className="w-full rounded-xl px-6 py-4 font-display font-bold tracking-wide text-emerald-200 border border-emerald-400/45 bg-emerald-500/15 flex items-center justify-center gap-2 hover:bg-emerald-500/20 transition-colors"
                    >
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      YOU&apos;RE IN THE DRAW!
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleJoin}
                      disabled={joining}
                      className="neon-btn w-full py-4 text-base sm:text-lg"
                    >
                      {joining ? (
                        <>
                          <span className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                          VERIFYING ENTRY…
                        </>
                      ) : (
                        <>
                          <Zap className="w-5 h-5" />
                          JOIN GIVEAWAY
                        </>
                      )}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => toast.error('This giveaway has ended!')}
                    className="w-full rounded-xl px-6 py-4 font-display font-bold tracking-wide text-slate-400 border border-white/10 bg-white/5 flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <Lock className="w-5 h-5" />
                    {giveaway ? 'GIVEAWAY ENDED' : 'NO ACTIVE GIVEAWAY'}
                  </button>
                )}

                {!user && isActive && (
                  <p className="text-center text-xs text-slate-400">
                    Must be logged in to enter.{' '}
                    <Link href="/register" className="text-neon-cyan hover:underline font-medium">
                      Create a free account
                    </Link>
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  CSPRNG server-side draw
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-neon-purple" />
                  Anti-multi-account protected
                </span>
              </div>
            </div>
          </motion.div>

          {/* Center/Right Panel: Large Animated Spinning Wheel */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.6, delay: 0.1 }}
            className="lg:col-span-7 order-1 lg:order-2 flex justify-center"
          >
            <SpinningWheel
              participants={participants}
              winnerUsername={giveaway?.winnerUsername}
              status={giveaway?.status ?? 'active'}
              spinTrigger={spinTrigger}
              revealWinner={winnerRevealed}
              onSpinComplete={handleSpinComplete}
            />
          </motion.div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="text-center mb-10">
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
            How It <span className="neon-text">Works</span>
          </h2>
          <p className="mt-2 text-slate-400 text-sm sm:text-base">
            Fair, transparent, and fully automated 48-hour KLAR.GG key drops.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              step: '01',
              title: 'Create Your Account',
              desc: 'Register with a unique username and verified email. Passwords are encrypted with bcrypt and protected by secure HTTP-only cookies.',
              icon: UserPlus,
              color: 'text-neon-purple',
            },
            {
              step: '02',
              title: 'Claim Your Wheel Slot',
              desc: 'Click JOIN GIVEAWAY before the 48-hour countdown ends. Your real username appears on the live wheel instantly — one entry per device.',
              icon: Zap,
              color: 'text-neon-cyan',
            },
            {
              step: '03',
              title: 'Provably Fair Draw',
              desc: 'When time expires, our server uses a cryptographic random generator (crypto.randomInt) to pick one winner and stores the audit proof hash.',
              icon: ShieldCheck,
              color: 'text-emerald-400',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="glass-card-hover p-6 relative overflow-hidden">
                <span className="absolute top-4 right-5 font-mono text-4xl font-bold text-white/5">
                  {item.step}
                </span>
                <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center mb-4">
                  <Icon className={`w-6 h-6 ${item.color}`} />
                </div>
                <h3 className="font-display text-lg font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Latest Winners */}
      <section id="winners" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
              Latest <span className="neon-text">Winners</span>
            </h2>
            <p className="mt-1.5 text-slate-400 text-sm">
              Verified champions selected server-side from MongoDB giveaway records.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 rounded-full px-3.5 py-1.5">
            <Trophy className="w-3.5 h-3.5" />
            {recentWinners.length} Completed Draw{recentWinners.length === 1 ? '' : 's'}
          </div>
        </div>

        {recentWinners.length === 0 ? (
          <div className="glass-card p-10 text-center">
            <Trophy className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <h3 className="font-display text-lg font-semibold text-slate-200">
              No completed giveaways yet
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              Once the current 48-hour giveaway finishes, the winner and CSPRNG draw proof will
              appear right here!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {recentWinners.map((w) => (
              <div key={w.id} className="glass-card-hover p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-widest text-amber-300 flex items-center gap-1">
                      <Trophy className="w-3.5 h-3.5" /> Winner
                    </span>
                    <h3 className="mt-1 font-display text-xl font-bold text-white break-words">
                      {w.winnerUsername}
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">{w.title}</p>
                  </div>
                  <span className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-1 text-[11px] font-mono text-neon-cyan shrink-0">
                    {w.eligibleCount} entries
                  </span>
                </div>
                <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400 font-mono">
                  <span>{formatDate(w.finishedAt)}</span>
                  {w.seedHash && (
                    <span className="text-emerald-300">#{getShortHash(w.seedHash)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Participant Roster Modal */}
      <AnimatePresence>
        {rosterOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
            onClick={() => setRosterOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md glass-card p-6 max-h-[82vh] flex flex-col"
            >
              <div className="flex items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-white">
                    Wheel Participants ({participants.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Every listed player has an equal chance to win.
                  </p>
                </div>
                <button
                  onClick={() => setRosterOpen(false)}
                  className="p-2 rounded-lg border border-white/10 hover:bg-white/10 text-slate-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative mb-3">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Search username…"
                  className="gaming-input pl-9 !py-2"
                />
              </div>

              <div className="overflow-y-auto space-y-1.5 pr-1 flex-1">
                {filteredRoster.length === 0 ? (
                  <p className="text-center text-sm text-slate-500 py-8">
                    No matching participants found.
                  </p>
                ) : (
                  filteredRoster.map((p, idx) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 rounded-xl bg-void/60 border border-white/5 text-sm"
                    >
                      <span className="flex items-center gap-2.5 text-slate-100 font-medium">
                        <span className="font-mono text-[11px] text-slate-500 w-6">
                          #{idx + 1}
                        </span>
                        {p.username}
                        {giveaway?.winnerUsername?.toLowerCase() === p.username.toLowerCase() && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300">
                            WINNER
                          </span>
                        )}
                      </span>
                      {p.joinedAt && (
                        <span className="text-[11px] font-mono text-slate-500">
                          {new Date(p.joinedAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Winner Celebration Popup */}
      <WinnerModal
        open={winnerModalOpen}
        winner={winnerInfo}
        onClose={() => setWinnerModalOpen(false)}
        onReplay={() => {
          setWinnerModalOpen(false);
          setSpinTrigger((n) => n + 1);
        }}
      />

      {/* Discord membership verification */}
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
