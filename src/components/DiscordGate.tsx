'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  MessageCircle,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  Loader2,
  X,
  AlertTriangle,
} from 'lucide-react';
import { toast } from 'sonner';

export interface DiscordStatus {
  required: boolean;
  verified: boolean;
  oauthEnabled: boolean;
  inviteUrl: string;
  mode: 'oauth' | 'manual';
  discordUsername?: string | null;
  verifiedAt?: string | null;
  reason?: string;
}

export const DEFAULT_DISCORD_INVITE = 'https://discord.gg/qaysJzfzZ';

/**
 * Loads and refreshes the current user's Discord gate status.
 * Status is checked server-side; the browser never decides verification.
 */
export function useDiscordStatus(userId?: string | null) {
  const [status, setStatus] = useState<DiscordStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(
    async (options?: { forceRefresh?: boolean }) => {
      if (!userId) {
        setStatus(null);
        return null;
      }
      setLoading(true);
      try {
        const res = await fetch(
          options?.forceRefresh ? '/api/discord/refresh' : '/api/discord/status',
          {
            method: options?.forceRefresh ? 'POST' : 'GET',
            cache: 'no-store',
          }
        );
        if (!res.ok) return null;
        const data = await res.json();
        if (data && typeof data.verified === 'boolean') {
          setStatus(data as DiscordStatus);
          return data as DiscordStatus;
        }
        return null;
      } catch {
        return null;
      } finally {
        setLoading(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { status, setStatus, loading, refresh };
}

interface DiscordGateModalProps {
  open: boolean;
  status: DiscordStatus | null;
  onClose: () => void;
  onVerified: (status: DiscordStatus) => void;
}

export function DiscordGateModal({ open, status, onClose, onVerified }: DiscordGateModalProps) {
  const [busy, setBusy] = useState(false);
  const inviteUrl = status?.inviteUrl || DEFAULT_DISCORD_INVITE;
  const oauthEnabled = status?.oauthEnabled ?? false;

  const handleVerify = async () => {
    if (oauthEnabled) {
      window.location.href = '/api/discord/start';
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/discord/status', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not confirm Discord membership.');
        return;
      }
      if (data.verified) {
        toast.success('Discord membership confirmed! You can now enter giveaways.');
        onVerified(data as DiscordStatus);
      } else {
        toast.error(data.error || 'Discord membership could not be confirmed.');
      }
    } catch {
      toast.error('Network error while confirming Discord membership.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-card w-full max-w-md p-6 space-y-5 relative"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              aria-label="Close Discord verification"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-indigo-500/15 border border-indigo-400/30">
                <MessageCircle className="w-6 h-6 text-indigo-300" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Discord membership required
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  You must join our Discord server before entering any giveaway.
                </p>
              </div>
            </div>

            <ol className="space-y-3 text-sm">
              <li className="flex gap-3 rounded-xl border border-white/10 bg-void/60 p-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <div className="space-y-2">
                  <p className="text-slate-200 font-medium">Join the server</p>
                  <a
                    href={inviteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-3 py-1.5 text-indigo-200 hover:bg-indigo-500/25 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Discord invite
                  </a>
                </div>
              </li>
              <li className="flex gap-3 rounded-xl border border-white/10 bg-void/60 p-3">
                <span className="shrink-0 w-6 h-6 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <div className="space-y-2">
                  <p className="text-slate-200 font-medium">
                    {oauthEnabled ? 'Verify with Discord' : 'Confirm you joined'}
                  </p>
                  <p className="text-xs text-slate-400">
                    {oauthEnabled
                      ? 'We check your Discord server list server-side. No password is ever shared.'
                      : 'Click the button after joining the server to unlock giveaway entries.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-emerald-200 hover:bg-emerald-500/25 transition-colors disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    {oauthEnabled ? 'Verify with Discord' : 'I joined the server'}
                  </button>
                </div>
              </li>
            </ol>

            <p className="text-[11px] text-slate-500 flex items-start gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-500" />
              Your Discord account is only used to check server membership. We never post or read
              your messages.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Compact status chip used in the join card and the dashboard. */
export function DiscordStatusBadge({ status }: { status: DiscordStatus | null }) {
  if (!status) return null;
  if (status.verified) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Discord verified{status.discordUsername ? ` • ${status.discordUsername}` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300">
      <AlertTriangle className="w-3.5 h-3.5" />
      Discord membership required
    </span>
  );
}
