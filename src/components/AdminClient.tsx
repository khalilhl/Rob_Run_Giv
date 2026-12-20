'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Users,
  Gift,
  Trophy,
  Plus,
  Play,
  Trash2,
  Flag,
  Ban,
  CheckCircle2,
  RefreshCw,
  MonitorSmartphone,
  Network,
  Activity,
  MessageSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { LoadingSpinner } from './LoadingSpinner';
import { WinnerChat, type ChatThreadSummary } from './WinnerChat';
import { formatDate, getShortHash, cn } from '@/lib/utils';

type TabKey = 'giveaways' | 'participants' | 'users' | 'anticheat' | 'chat';

interface AdminStats {
  totalUsers: number;
  flaggedUsersCount: number;
  blockedUsersCount: number;
  totalGiveaways: number;
  activeGiveawaysCount: number;
  finishedGiveawaysCount: number;
  totalParticipations: number;
  flaggedParticipationsCount: number;
  disqualifiedCount: number;
  recentEventsCount: number;
}

interface AdminGiveaway {
  id: string;
  title: string;
  description: string;
  prizeDetails: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'finished';
  winnerUsername: string | null;
  finishedAt: string | null;
  drawAudit: {
    algorithm: string;
    eligibleCount: number;
    seedHash: string;
    drawnAt: string;
    triggeredBy: string;
  } | null;
  participantCounts: {
    total: number;
    eligible: number;
    flagged: number;
  };
}

interface AdminUser {
  id: string;
  username: string;
  email: string;
  role: 'user' | 'admin';
  isFlagged: boolean;
  flagReason: string;
  isBlocked: boolean;
  blockReason: string;
  lastMaskedIp: string;
  participationsCount: number;
  createdAt: string;
}

interface AdminParticipant {
  id: string;
  username: string;
  email: string;
  giveawayId: string;
  giveawayTitle: string;
  giveawayStatus: 'active' | 'finished';
  isWinner: boolean;
  deviceHashShort: string;
  ipHashShort: string;
  maskedIp: string;
  status: 'eligible' | 'flagged' | 'disqualified';
  flagReason: string;
  joinedAt: string;
}

interface AntiCheatAccount {
  id: string;
  username: string;
  email: string;
  isFlagged: boolean;
  isBlocked?: boolean;
  blockReason?: string;
}

interface AntiCheatReport {
  multiAccountDevices: {
    deviceIdHash: string;
    deviceHashShort: string;
    accountCount: number;
    maskedIps: string[];
    lastSeen: string;
    accounts: AntiCheatAccount[];
  }[];
  sharedIps: {
    ipHash: string;
    ipHashShort: string;
    maskedIp: string;
    accountCount: number;
    latestAccount: string;
    accounts: AntiCheatAccount[];
  }[];
  flaggedParticipations: {
    id: string;
    username: string;
    giveawayId: string;
    maskedIp: string;
    deviceHashShort: string;
    flagReason: string;
    joinedAt: string;
  }[];
  events: {
    id: string;
    type: string;
    severity: 'low' | 'medium' | 'high';
    maskedIp: string;
    deviceHashShort: string;
    details: string;
    createdAt: string;
  }[];
}

export function AdminClient({ adminUsername }: { adminUsername: string }) {
  const [tab, setTab] = useState<TabKey>('giveaways');
  const [loading, setLoading] = useState(true);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [giveaways, setGiveaways] = useState<AdminGiveaway[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [participants, setParticipants] = useState<AdminParticipant[]>([]);
  const [antiCheat, setAntiCheat] = useState<AntiCheatReport | null>(null);
  const [chatThreads, setChatThreads] = useState<ChatThreadSummary[]>([]);
  const [chatUnreadTotal, setChatUnreadTotal] = useState(0);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(null);

  const [giveawayFilter, setGiveawayFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'blocked'>('active');

  // Create giveaway form
  const [title, setTitle] = useState('KLAR.GG Paid Key Drop');
  const [description, setDescription] = useState(
    'Join our 48-hour KLAR.GG key giveaway! Win a paid KLAR.GG key for free. Your username appears live on the spinning wheel and the winner is chosen by our secure server-side CSPRNG.'
  );
  const [prizeDetails, setPrizeDetails] = useState(
    'Paid KLAR.GG Key — delivered free to the winner'
  );
  const [durationHours, setDurationHours] = useState(48);
  const [creating, setCreating] = useState(false);

  const loadOverview = useCallback(async () => {
    const res = await fetch('/api/admin/overview', { cache: 'no-store' });
    if (!res.ok) {
      toast.error('Failed to load admin overview.');
      return;
    }
    const data = await res.json();
    setStats(data.stats);
    setGiveaways(data.giveaways);
    setUsers(data.users);
  }, []);

  const loadParticipants = useCallback(async () => {
    const params = new URLSearchParams();
    if (giveawayFilter !== 'all') params.set('giveawayId', giveawayFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    const res = await fetch(`/api/admin/participants?${params.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return;
    const data = await res.json();
    setParticipants(data.participants);
  }, [giveawayFilter, statusFilter]);

  const loadAntiCheat = useCallback(async () => {
    const res = await fetch('/api/admin/anti-cheat', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    setAntiCheat(data);
  }, []);

  const loadChatThreads = useCallback(async () => {
    const res = await fetch('/api/chat/threads', { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    const list: ChatThreadSummary[] = Array.isArray(data.threads) ? data.threads : [];
    setChatThreads(list);
    setChatUnreadTotal(Number(data.totalUnread || 0));
    setSelectedChatId((prev) =>
      prev && list.some((t) => t.giveawayId === prev) ? prev : list[0]?.giveawayId ?? null
    );
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadOverview(), loadParticipants(), loadAntiCheat(), loadChatThreads()]);
    } finally {
      setLoading(false);
    }
  }, [loadOverview, loadParticipants, loadAntiCheat, loadChatThreads]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!loading) {
      void loadParticipants();
    }
  }, [giveawayFilter, statusFilter, loading, loadParticipants]);

  const handleCreateGiveaway = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch('/api/giveaways', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description,
          prizeDetails,
          durationHours: Number(durationHours) || 48,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not create giveaway.');
        return;
      }
      toast.success('New giveaway launched!');
      await loadOverview();
    } finally {
      setCreating(false);
    }
  };

  const handleDrawWinner = async (giveawayId: string, giveawayTitle: string) => {
    const confirmed = window.confirm(
      `End "${giveawayTitle}" now and securely select ONE winner on the server? This cannot be undone.`
    );
    if (!confirmed) return;

    const res = await fetch(`/api/admin/giveaways/${giveawayId}/draw`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || 'Failed to finalize giveaway.');
      return;
    }
    toast.success(data.message || 'Winner selected!');
    await refreshAll();
  };

  const handleDeleteGiveaway = async (giveawayId: string, giveawayTitle: string) => {
    const confirmed = window.confirm(
      `Delete "${giveawayTitle}" and all of its participation records permanently?`
    );
    if (!confirmed) return;

    const res = await fetch(`/api/giveaways/${giveawayId}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || 'Failed to delete giveaway.');
      return;
    }
    toast.success('Giveaway deleted.');
    await refreshAll();
  };

  const handleParticipantAction = async (
    participantId: string,
    action: 'flag' | 'unflag' | 'disqualify' | 'reinstate'
  ) => {
    let reason = '';
    if (action === 'flag' || action === 'disqualify') {
      reason = window.prompt(`Optional reason to ${action} this participant:`) ?? '';
    }

    const res = await fetch(`/api/admin/participants/${participantId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, reason }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || 'Action failed.');
      return;
    }
    toast.success(data.message || 'Participant updated.');
    await Promise.all([loadOverview(), loadParticipants(), loadAntiCheat()]);
  };

  const handleUserBlockAction = async (user: AdminUser, action: 'block' | 'unblock') => {
    let reason = '';
    if (action === 'block') {
      const answer = window.prompt(
        `Reason for blocking "${user.username}"? Every device linked to this account will also be blacklisted, so the block survives VPN/IP changes.`,
        'Multi-account abuse'
      );
      if (answer === null) return;
      reason = answer;
    } else if (!window.confirm(`Unblock "${user.username}" and release their devices?`)) {
      return;
    }

    const res = await fetch(`/api/admin/users/${user.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, reason }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || 'Action failed.');
      return;
    }
    toast.success(data.message || 'Account updated.');
    await Promise.all([loadOverview(), loadAntiCheat()]);
  };

  const handleBlockCluster = async (
    type: 'device' | 'ip',
    hash: string,
    userIds: string[],
    label: string
  ) => {
    const confirmed = window.confirm(
      `Block all ${userIds.length} account(s) in ${label}?\n\nEvery device linked to these accounts will also be blacklisted, so they stay blocked even after changing IP with a VPN.`
    );
    if (!confirmed) return;

    const answer = window.prompt(
      'Reason for this block:',
      type === 'device'
        ? 'Multiple accounts detected on the same device.'
        : 'Multiple accounts detected on the same IP address.'
    );
    if (answer === null) return;

    const res = await fetch('/api/admin/anti-cheat/block', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type,
        userIds,
        deviceIdHash: type === 'device' ? hash : undefined,
        ipHash: type === 'ip' ? hash : undefined,
        reason: answer,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || 'Failed to block cluster.');
      return;
    }
    toast.success(data.message || 'Cluster blocked.');
    await Promise.all([loadOverview(), loadParticipants(), loadAntiCheat()]);
  };

  if (loading && !stats) {
    return <LoadingSpinner label="Loading admin command center..." />;
  }

  const activeUsers = users.filter((u) => !u.isBlocked);
  const blockedUsers = users.filter((u) => u.isBlocked);
  const visibleUsers =
    userFilter === 'blocked' ? blockedUsers : userFilter === 'active' ? activeUsers : users;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-[0.2em] text-fuchsia-300">
            <ShieldCheck className="w-4 h-4" /> Server-Verified Admin Access
          </span>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-extrabold text-white">
            Admin <span className="neon-text">Command Center</span>
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Signed in as <span className="text-slate-200 font-semibold">{adminUsername}</span> •
            Manage 48-hour giveaways, winners, and anti-cheat alerts.
          </p>
        </div>
        <button onClick={() => void refreshAll()} className="ghost-btn text-sm">
          <RefreshCw className="w-4 h-4 text-neon-cyan" />
          Refresh Data
        </button>
      </div>

      {/* KPI Cards */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-card p-5">
            <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-neon-cyan" /> Registered Users
            </div>
            <div className="mt-2 font-display text-3xl font-extrabold text-white">
              {stats.totalUsers}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {stats.flaggedUsersCount} flagged • {stats.blockedUsersCount} blocked
            </div>
          </div>

          <div className="glass-card p-5">
            <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center gap-1.5">
              <Gift className="w-4 h-4 text-neon-purple" /> Giveaways
            </div>
            <div className="mt-2 font-display text-3xl font-extrabold text-white">
              {stats.totalGiveaways}
            </div>
            <div className="mt-1 text-xs text-emerald-300">
              {stats.activeGiveawaysCount} active • {stats.finishedGiveawaysCount} finished
            </div>
          </div>

          <div className="glass-card p-5">
            <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center gap-1.5">
              <Trophy className="w-4 h-4 text-amber-300" /> Total Entries
            </div>
            <div className="mt-2 font-display text-3xl font-extrabold text-white">
              {stats.totalParticipations}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {stats.disqualifiedCount} disqualified
            </div>
          </div>

          <div className="glass-card p-5">
            <div className="text-[11px] font-mono uppercase text-slate-400 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-400" /> Anti-Cheat Alerts
            </div>
            <div className="mt-2 font-display text-3xl font-extrabold text-rose-300">
              {stats.flaggedParticipationsCount}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {stats.recentEventsCount} events (7d)
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {(
          [
            { key: 'giveaways', label: 'Giveaways', icon: Gift },
            { key: 'participants', label: 'Participants', icon: Trophy },
            { key: 'users', label: 'Users', icon: Users },
            { key: 'anticheat', label: 'Anti-Cheat Center', icon: ShieldAlert },
            { key: 'chat', label: 'Winner Chat', icon: MessageSquare },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all',
                active
                  ? 'bg-neon-gradient text-white shadow-glow-purple'
                  : 'bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10'
              )}
            >
              <Icon className="w-4 h-4" />
              {t.label}
              {t.key === 'anticheat' && stats && stats.flaggedParticipationsCount > 0 && (
                <span className="ml-1 rounded-full bg-rose-500 text-white text-[10px] px-1.5 py-0.5 font-mono">
                  {stats.flaggedParticipationsCount}
                </span>
              )}
              {t.key === 'chat' && chatUnreadTotal > 0 && (
                <span className="ml-1 rounded-full bg-neon-cyan text-void text-[10px] px-1.5 py-0.5 font-mono font-bold">
                  {chatUnreadTotal}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: Giveaways */}
      {tab === 'giveaways' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Giveaway Form */}
          <form onSubmit={handleCreateGiveaway} className="lg:col-span-5 glass-card p-6 space-y-4 h-fit">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Plus className="w-5 h-5 text-neon-cyan" /> Create New Giveaway
            </h2>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Giveaway Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="gaming-input"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Description</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="gaming-input resize-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Prize Details</label>
              <input
                required
                value={prizeDetails}
                onChange={(e) => setPrizeDetails(e.target.value)}
                className="gaming-input"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Duration (hours — default 48)
              </label>
              <input
                type="number"
                step="0.5"
                min="0.1"
                max="720"
                required
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className="gaming-input font-mono"
              />
            </div>

            <button type="submit" disabled={creating} className="neon-btn w-full !py-3">
              {creating ? 'Launching…' : 'Launch Giveaway'}
            </button>
          </form>

          {/* Giveaway List */}
          <div className="lg:col-span-7 space-y-4">
            {giveaways.length === 0 ? (
              <div className="glass-card p-10 text-center text-slate-400">
                No giveaways created yet. Launch your first 48-hour giveaway on the left!
              </div>
            ) : (
              giveaways.map((g) => (
                <div key={g.id} className="glass-card p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-display text-lg font-bold text-white">{g.title}</h3>
                        <span
                          className={
                            g.status === 'active' ? 'status-pill-active' : 'status-pill-finished'
                          }
                        >
                          {g.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">
                        {formatDate(g.startDate)} → {formatDate(g.endDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {g.status === 'active' && (
                        <button
                          onClick={() => void handleDrawWinner(g.id, g.title)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5" /> End &amp; Draw Winner
                        </button>
                      )}
                      {g.status === 'finished' && g.winnerUsername && (
                        <button
                          onClick={() => {
                            setSelectedChatId(g.id);
                            setTab('chat');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-neon-cyan/15 border border-neon-cyan/40 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-neon-cyan/25 transition-colors"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> Chat Winner
                        </button>
                      )}
                      <button
                        onClick={() => void handleDeleteGiveaway(g.id, g.title)}
                        className="p-2 rounded-xl border border-white/10 bg-white/5 text-slate-400 hover:text-red-300 hover:border-red-400/40 transition-colors"
                        title="Delete giveaway"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl bg-void/60 border border-white/5 p-2.5">
                      <span className="text-slate-500 block">Eligible Entries</span>
                      <span className="font-mono text-white font-semibold">
                        {g.participantCounts.eligible}
                      </span>
                    </div>
                    <div className="rounded-xl bg-void/60 border border-white/5 p-2.5">
                      <span className="text-slate-500 block">Flagged</span>
                      <span className="font-mono text-amber-300 font-semibold">
                        {g.participantCounts.flagged}
                      </span>
                    </div>
                    <div className="rounded-xl bg-void/60 border border-white/5 p-2.5">
                      <span className="text-slate-500 block">Winner</span>
                      <span className="font-mono text-emerald-300 font-semibold">
                        {g.winnerUsername || (g.status === 'finished' ? 'No entries' : 'Pending')}
                      </span>
                    </div>
                  </div>

                  {g.drawAudit && (
                    <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                      <span>
                        {g.drawAudit.algorithm} • Trigger: {g.drawAudit.triggeredBy}
                      </span>
                      <span className="text-emerald-300">
                        Proof: {getShortHash(g.drawAudit.seedHash)}…
                      </span>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB: Participants */}
      {tab === 'participants' && (
        <div className="glass-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-white">
              Manage Participants ({participants.length})
            </h2>
            <div className="flex flex-wrap gap-2">
              <select
                value={giveawayFilter}
                onChange={(e) => setGiveawayFilter(e.target.value)}
                className="gaming-input !w-auto !py-2 text-xs"
              >
                <option value="all">All Giveaways</option>
                {giveaways.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="gaming-input !w-auto !py-2 text-xs"
              >
                <option value="all">All Statuses</option>
                <option value="eligible">Eligible</option>
                <option value="flagged">Flagged</option>
                <option value="disqualified">Disqualified</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 font-mono uppercase">
                  <th className="py-3 pr-4">User</th>
                  <th className="py-3 pr-4">Giveaway</th>
                  <th className="py-3 pr-4">Device / IP</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Joined</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {participants.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-500">
                      No participants match this filter.
                    </td>
                  </tr>
                ) : (
                  participants.map((p) => (
                    <tr key={p.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          {p.username}
                          {p.isWinner && (
                            <span className="text-[10px] font-mono bg-amber-400/20 text-amber-300 px-1.5 py-0.5 rounded">
                              WIN
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500">{p.email}</div>
                      </td>
                      <td className="py-3 pr-4 text-slate-300">{p.giveawayTitle}</td>
                      <td className="py-3 pr-4 font-mono text-slate-400">
                        <div>dev: {p.deviceHashShort}</div>
                        <div>ip: {p.maskedIp}</div>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono uppercase text-[10px]',
                            p.status === 'eligible' && 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30',
                            p.status === 'flagged' && 'bg-amber-500/15 text-amber-300 border border-amber-400/30',
                            p.status === 'disqualified' && 'bg-red-500/15 text-red-300 border border-red-400/30'
                          )}
                        >
                          {p.status}
                        </span>
                        {p.flagReason && (
                          <div className="mt-1 text-[10px] text-amber-200/80 max-w-[200px]">
                            {p.flagReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-400">
                        {formatDate(p.joinedAt)}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {p.status === 'eligible' && (
                            <button
                              onClick={() => void handleParticipantAction(p.id, 'flag')}
                              className="p-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                              title="Flag for review"
                            >
                              <Flag className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {(p.status === 'flagged' || p.status === 'disqualified') && (
                            <button
                              onClick={() => void handleParticipantAction(p.id, 'reinstate')}
                              className="p-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                              title="Reinstate as eligible"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {p.status !== 'disqualified' && p.giveawayStatus === 'active' && (
                            <button
                              onClick={() => void handleParticipantAction(p.id, 'disqualify')}
                              className="p-1.5 rounded-lg border border-red-400/30 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                              title="Disqualify entry"
                            >
                              <Ban className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: Users */}
      {tab === 'users' && (
        <div className="glass-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-white">
              {userFilter === 'blocked'
                ? 'Blocked Accounts'
                : userFilter === 'active'
                  ? 'Active Accounts'
                  : 'Registered Users'}{' '}
              ({visibleUsers.length})
            </h2>
            <div className="flex items-center gap-1.5 text-xs">
              {(
                [
                  { key: 'active', label: `Active (${activeUsers.length})` },
                  { key: 'blocked', label: `Blocked (${blockedUsers.length})` },
                  { key: 'all', label: `All (${users.length})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  onClick={() => setUserFilter(opt.key)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg border font-mono uppercase text-[11px] transition',
                    userFilter === opt.key
                      ? 'border-neon-cyan/50 bg-cyan-500/15 text-cyan-200'
                      : 'border-white/10 bg-white/5 text-slate-400 hover:text-slate-200'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 font-mono uppercase">
                  <th className="py-3 pr-4">Username</th>
                  <th className="py-3 pr-4">Email</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Entries</th>
                  <th className="py-3 pr-4">Masked IP</th>
                  <th className="py-3 pr-4">Flag</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visibleUsers.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">
                      {userFilter === 'blocked'
                        ? 'No blocked accounts.'
                        : 'No accounts in this list.'}
                    </td>
                  </tr>
                )}
                {visibleUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-semibold text-white">{u.username}</td>
                    <td className="py-3 pr-4 text-slate-300">{u.email}</td>
                    <td className="py-3 pr-4 font-mono uppercase">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px]',
                          u.role === 'admin'
                            ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/30'
                            : 'bg-white/5 text-slate-300 border border-white/10'
                        )}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-neon-cyan">{u.participationsCount}</td>
                    <td className="py-3 pr-4 font-mono text-slate-400">{u.lastMaskedIp}</td>
                    <td className="py-3 pr-4">
                      {u.isFlagged ? (
                        <span className="text-amber-300 text-[11px]" title={u.flagReason}>
                          Flagged
                        </span>
                      ) : (
                        <span className="text-emerald-400 text-[11px]">Clean</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      {u.role === 'admin' ? (
                        <span className="text-slate-500 text-[11px]">Protected</span>
                      ) : u.isBlocked ? (
                        <div className="flex items-center gap-2">
                          <span
                            className="text-rose-300 text-[11px] font-semibold"
                            title={u.blockReason}
                          >
                            Blocked
                          </span>
                          <button
                            onClick={() => void handleUserBlockAction(u, 'unblock')}
                            className="p-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                            title="Unblock account and release devices"
                          >
                            <ShieldCheck className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => void handleUserBlockAction(u, 'block')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-rose-200 hover:bg-rose-500/20"
                          title="Block account and every device it used (works even after VPN changes)"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Block
                        </button>
                      )}
                    </td>
                    <td className="py-3 font-mono text-slate-400">{formatDate(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: Anti-Cheat Center */}
      {tab === 'anticheat' && antiCheat && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-4 text-xs text-cyan-100 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-cyan-300 shrink-0 mt-0.5" />
            <div>
              <strong>Human Review Policy:</strong> Multiple legitimate users (families, dorms,
              schools) can share the same IP address, so shared IPs are flagged for review only.
              When you confirm abuse, <strong>Block all</strong> blacklists every account plus the
              hashed device cookie of each one — the device hash stays identical after an IP/VPN
              change, so the block keeps working. Blocked visitors are rejected on login, register
              and giveaway join.
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Shared Devices */}
            <div className="glass-card p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <MonitorSmartphone className="w-5 h-5 text-rose-400" />
                Multi-Account Devices ({antiCheat.multiAccountDevices.length})
              </h3>
              {antiCheat.multiAccountDevices.length === 0 ? (
                <p className="text-sm text-slate-400">No devices linked to multiple accounts.</p>
              ) : (
                <div className="space-y-3">
                  {antiCheat.multiAccountDevices.map((d) => (
                    <div
                      key={d.deviceHashShort}
                      className="rounded-xl border border-rose-400/30 bg-rose-500/5 p-3.5 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-rose-300 font-semibold">
                          Device #{d.deviceHashShort}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 font-mono">
                            {d.accountCount} accounts
                          </span>
                          <button
                            onClick={() =>
                              void handleBlockCluster(
                                'device',
                                d.deviceIdHash,
                                d.accounts.map((a) => a.id),
                                `device #${d.deviceHashShort}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-rose-100 hover:bg-rose-500/25"
                            title="Block every account on this device (device hash stays the same after a VPN change)"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Block all
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {d.accounts.map((a) => (
                          <span
                            key={a.id}
                            className="px-2 py-1 rounded-lg bg-void/70 border border-white/10 text-slate-200"
                          >
                            {a.username} ({a.email})
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Shared IPs */}
            <div className="glass-card p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Network className="w-5 h-5 text-amber-300" />
                Shared IP Addresses ({antiCheat.sharedIps.length})
              </h3>
              {antiCheat.sharedIps.length === 0 ? (
                <p className="text-sm text-slate-400">No shared IP clusters detected.</p>
              ) : (
                <div className="space-y-3">
                  {antiCheat.sharedIps.map((ip) => (
                    <div
                      key={ip.ipHashShort}
                      className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3.5 text-xs space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-amber-300 font-semibold">
                          {ip.maskedIp} (#{ip.ipHashShort})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-mono">
                            {ip.accountCount} accounts
                          </span>
                          <button
                            onClick={() =>
                              void handleBlockCluster(
                                'ip',
                                ip.ipHash,
                                ip.accounts.map((a) => a.id),
                                `IP ${ip.maskedIp}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-amber-100 hover:bg-amber-500/25"
                            title="Block every account on this IP and blacklist the network hash"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Block all
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {ip.accounts.map((a) => (
                          <span
                            key={a.id}
                            className="px-2 py-1 rounded-lg bg-void/70 border border-white/10 text-slate-200"
                          >
                            {a.username}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Flagged Participation Review Queue */}
          <div className="glass-card p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Flag className="w-5 h-5 text-amber-300" />
              Flagged Entries Awaiting Review ({antiCheat.flaggedParticipations.length})
            </h3>
            {antiCheat.flaggedParticipations.length === 0 ? (
              <p className="text-sm text-slate-400">All giveaway entries look clean!</p>
            ) : (
              <div className="space-y-2.5">
                {antiCheat.flaggedParticipations.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-amber-400/30 bg-void/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-white text-sm">{p.username}</span>
                      <span className="ml-2 font-mono text-slate-400">
                        {p.maskedIp} • dev #{p.deviceHashShort}
                      </span>
                      <p className="mt-1 text-amber-200/90">{p.flagReason}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => void handleParticipantAction(p.id, 'reinstate')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-emerald-200 hover:bg-emerald-500/25"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => void handleParticipantAction(p.id, 'disqualify')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-400/40 bg-red-500/15 px-3 py-1.5 text-red-200 hover:bg-red-500/25"
                      >
                        <Ban className="w-3.5 h-3.5" /> Disqualify
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Security Event Log */}
          <div className="glass-card p-6 space-y-4">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-neon-cyan" />
              Recent Anti-Cheat Event Log ({antiCheat.events.length})
            </h3>
            {antiCheat.events.length === 0 ? (
              <p className="text-sm text-slate-400">No suspicious events recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {antiCheat.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-white/10 bg-void/55 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={cn(
                            'font-mono uppercase text-[10px] px-2 py-0.5 rounded-full',
                            ev.severity === 'high' && 'bg-rose-500/20 text-rose-300',
                            ev.severity === 'medium' && 'bg-amber-500/20 text-amber-300',
                            ev.severity === 'low' && 'bg-emerald-500/20 text-emerald-300'
                          )}
                        >
                          {ev.type}
                        </span>
                        <span className="font-mono text-slate-500">
                          {ev.maskedIp} • dev #{ev.deviceHashShort}
                        </span>
                      </div>
                      <p className="text-slate-300">{ev.details}</p>
                    </div>
                    <span className="font-mono text-slate-500 shrink-0">
                      {formatDate(ev.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: Winner Chat */}
      {tab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Thread List */}
          <div className="lg:col-span-4 glass-card p-4 space-y-3 h-fit max-h-[560px] overflow-y-auto">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-neon-cyan" />
                Winner Threads ({chatThreads.length})
              </h2>
              <button
                type="button"
                onClick={() => void loadChatThreads()}
                className="p-1.5 rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                title="Refresh threads"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            {chatThreads.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 bg-void/40 p-6 text-center text-xs text-slate-400">
                No completed giveaways with a winner yet. Once a giveaway ends with a winner,
                their private delivery chat appears here.
              </div>
            ) : (
              <div className="space-y-2">
                {chatThreads.map((thread) => {
                  const selected = thread.giveawayId === selectedChatId;
                  return (
                    <button
                      key={thread.giveawayId}
                      type="button"
                      onClick={() => setSelectedChatId(thread.giveawayId)}
                      className={cn(
                        'w-full text-left rounded-xl p-3 border transition-all',
                        selected
                          ? 'border-neon-purple/70 bg-neon-purple/15 shadow-glow-purple'
                          : 'border-white/10 bg-void/55 hover:bg-white/5'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-bold text-sm text-white flex items-center gap-1.5 truncate">
                          <Trophy className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          {thread.winnerUsername}
                        </span>
                        {thread.unreadCount > 0 && (
                          <span className="rounded-full bg-neon-cyan text-void text-[10px] font-mono font-bold px-2 py-0.5 shrink-0">
                            {thread.unreadCount} new
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">
                        {thread.giveawayTitle}
                        {thread.winnerEmail ? ` • ${thread.winnerEmail}` : ''}
                      </div>
                      <div className="text-xs text-slate-300/80 truncate mt-1.5">
                        {thread.lastMessage
                          ? `${thread.lastMessage.senderRole === 'admin' ? 'You: ' : ''}${thread.lastMessage.body}`
                          : 'No messages yet — start the conversation.'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Active Chat Panel */}
          <div className="lg:col-span-8">
            {(() => {
              const active = chatThreads.find((t) => t.giveawayId === selectedChatId);
              if (!active) {
                return (
                  <div className="glass-card p-12 text-center text-slate-400 text-sm h-[520px] flex flex-col items-center justify-center gap-2">
                    <MessageSquare className="w-10 h-10 text-slate-600" />
                    <p>Select a winner thread to open the private delivery chat.</p>
                  </div>
                );
              }
              return (
                <WinnerChat
                  giveawayId={active.giveawayId}
                  giveawayTitle={active.giveawayTitle}
                  winnerUsername={active.winnerUsername}
                  prizeDetails={active.prizeDetails}
                  viewerRole="admin"
                  onMessagesRead={() => void loadChatThreads()}
                />
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
