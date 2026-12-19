'use client';

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trophy, Sparkles, ShieldCheck, X, Users, Calendar, RotateCcw } from 'lucide-react';
import { formatDate, getShortHash } from '@/lib/utils';

export interface WinnerInfo {
  winnerUsername: string;
  giveawayTitle: string;
  prizeDetails: string;
  eligibleCount: number;
  joinedAt?: string | null;
  drawnAt?: string | null;
  seedHash?: string | null;
  algorithm?: string | null;
}

interface WinnerModalProps {
  open: boolean;
  winner: WinnerInfo | null;
  onClose: () => void;
  onReplay?: () => void;
}

export function WinnerModal({ open, winner, onClose, onReplay }: WinnerModalProps) {
  return (
    <AnimatePresence>
      {open && winner && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.78, opacity: 0, y: 24 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.85, opacity: 0, y: 16 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-lg rounded-3xl border border-neon-purple/50 bg-gradient-to-b from-nebula via-cosmic to-void p-7 sm:p-8 shadow-[0_0_80px_-10px_rgba(168,85,247,0.65)] overflow-hidden"
          >
            {/* Glow orbs */}
            <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-72 h-72 rounded-full bg-neon-purple/30 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 right-0 w-64 h-64 rounded-full bg-neon-cyan/25 blur-3xl" />

            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-2 rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Close winner popup"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="relative text-center">
              <motion.div
                initial={{ rotate: -14, scale: 0.6 }}
                animate={{ rotate: 0, scale: 1 }}
                transition={{ delay: 0.1, type: 'spring', stiffness: 220 }}
                className="mx-auto w-20 h-20 rounded-2xl bg-gradient-to-br from-amber-400 via-fuchsia-500 to-cyan-400 p-[2px] shadow-[0_0_40px_rgba(251,191,36,0.45)]"
              >
                <div className="w-full h-full rounded-[14px] bg-cosmic flex items-center justify-center">
                  <Trophy className="w-10 h-10 text-amber-300" />
                </div>
              </motion.div>

              <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3.5 py-1 text-xs font-display font-bold tracking-[0.2em] text-amber-300 uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                Official Winner
              </div>

              <h2 className="mt-4 font-display text-3xl sm:text-4xl font-extrabold neon-text break-words">
                {winner.winnerUsername}
              </h2>

              <p className="mt-2 text-sm text-slate-300">
                Won <span className="text-white font-semibold">{winner.giveawayTitle}</span>
              </p>

              <div className="mt-4 rounded-2xl border border-white/10 bg-void/60 p-4 text-left space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-400">Prize</span>
                  <span className="text-slate-100 font-medium text-right max-w-[65%]">
                    {winner.prizeDetails}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-slate-400">
                    <Users className="w-3.5 h-3.5 text-neon-cyan" /> Eligible Entries
                  </span>
                  <span className="font-mono text-white font-semibold">
                    {winner.eligibleCount}
                  </span>
                </div>
                {winner.joinedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Calendar className="w-3.5 h-3.5 text-neon-purple" /> Joined Giveaway
                    </span>
                    <span className="font-mono text-slate-200">
                      {formatDate(winner.joinedAt)}
                    </span>
                  </div>
                )}
                {winner.drawnAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Drawn At</span>
                    <span className="font-mono text-slate-200">
                      {formatDate(winner.drawnAt)}
                    </span>
                  </div>
                )}
                {winner.seedHash && (
                  <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-emerald-300">
                      <ShieldCheck className="w-3.5 h-3.5" /> CSPRNG Proof Hash
                    </span>
                    <span className="font-mono text-emerald-200">
                      {getShortHash(winner.seedHash)}…
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-6 flex flex-col sm:flex-row gap-2.5 justify-center">
                {onReplay && (
                  <button onClick={onReplay} className="ghost-btn text-sm">
                    <RotateCcw className="w-4 h-4 text-neon-cyan" />
                    Replay Spin
                  </button>
                )}
                <button onClick={onClose} className="neon-btn text-sm !py-2.5 !px-6">
                  Awesome!
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
