'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Volume2, VolumeX, Play, Users, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface WheelParticipant {
  id: string;
  username: string;
  joinedAt?: string;
  status?: string;
}

interface SpinningWheelProps {
  participants: WheelParticipant[];
  /**
   * Authoritative server-selected winner username.
   * The wheel NEVER selects a winner locally; it only animates to land on this username.
   */
  winnerUsername?: string | null;
  status: 'active' | 'finished';
  /** Increment this number to trigger a deterministic spin animation to `winnerUsername`. */
  spinTrigger?: number;
  /** When false, the winner is kept hidden until the spin has landed (parent reveals after completion). */
  revealWinner?: boolean;
  onSpinComplete?: (winnerUsername: string) => void;
}

const SEGMENT_PALETTE = [
  '#7c3aed', // neon violet
  '#2563eb', // electric blue
  '#0891b2', // deep cyan
  '#c026d3', // fuchsia neon
  '#4f46e5', // indigo
  '#06b6d4', // cyan glow
  '#9333ea', // purple
  '#0284c7', // sky blue
  '#db2777', // magenta
  '#6d28d9', // royal purple
];

const MAX_VISUAL_SEGMENTS = 48;

function fireWinnerConfetti() {
  const colors = ['#a855f7', '#06b6d4', '#3b82f6', '#f472b6', '#fbbf24'];
  confetti({
    particleCount: 110,
    spread: 85,
    origin: { y: 0.55 },
    colors,
  });
  window.setTimeout(() => {
    confetti({
      particleCount: 65,
      angle: 60,
      spread: 60,
      origin: { x: 0.1, y: 0.65 },
      colors,
    });
    confetti({
      particleCount: 65,
      angle: 120,
      spread: 60,
      origin: { x: 0.9, y: 0.65 },
      colors,
    });
  }, 260);
}

export function SpinningWheel({
  participants,
  winnerUsername,
  status,
  spinTrigger = 0,
  revealWinner = true,
  onSpinComplete,
}: SpinningWheelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotationRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastSegmentRef = useRef<number>(-1);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastTriggerRef = useRef<number>(0);

  const [muted, setMuted] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [highlightedName, setHighlightedName] = useState<string | null>(null);

  // Build visible slices while guaranteeing the server-selected winner is ALWAYS displayed
  const { visibleSlices, isWindowed } = useMemo(() => {
    if (participants.length === 0) {
      return { visibleSlices: [] as WheelParticipant[], isWindowed: false };
    }
    if (participants.length <= MAX_VISUAL_SEGMENTS) {
      return { visibleSlices: participants, isWindowed: false };
    }

    // Windowed display for very large participant pools (>48) while every entry remains in the server draw
    const sampled = participants.slice(0, MAX_VISUAL_SEGMENTS);
    if (
      winnerUsername &&
      !sampled.some((p) => p.username.toLowerCase() === winnerUsername.toLowerCase())
    ) {
      const winnerObj = participants.find(
        (p) => p.username.toLowerCase() === winnerUsername.toLowerCase()
      ) ?? { id: 'winner-slot', username: winnerUsername };
      sampled[sampled.length - 1] = winnerObj;
    }
    return { visibleSlices: sampled, isWindowed: true };
  }, [participants, winnerUsername]);

  const ensureAudioContext = useCallback(() => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        audioCtxRef.current = new Ctx();
      }
    }
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const playTick = useCallback(() => {
    if (muted) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(760, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(320, ctx.currentTime + 0.032);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.038);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.04);
    } catch {
      // Ignore audio errors on locked contexts
    }
  }, [muted, ensureAudioContext]);

  const playWinChime = useCallback(() => {
    if (muted) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = ctx.currentTime + idx * 0.1;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.48);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.52);
      });
    } catch {
      // Ignore audio errors
    }
  }, [muted, ensureAudioContext]);

  const drawWheel = useCallback(
    (angleRad: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const size = 560;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const outerRadius = 256;
      const wheelRadius = 236;

      // Outer luminous bezel ring
      const bezelGrad = ctx.createLinearGradient(0, 0, size, size);
      bezelGrad.addColorStop(0, '#a855f7');
      bezelGrad.addColorStop(0.5, '#3b82f6');
      bezelGrad.addColorStop(1, '#06b6d4');

      ctx.beginPath();
      ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#090612';
      ctx.fill();
      ctx.lineWidth = 5;
      ctx.strokeStyle = bezelGrad;
      ctx.stroke();

      // LED bulbs around rim
      const bulbCount = 24;
      for (let i = 0; i < bulbCount; i++) {
        const a = (i / bulbCount) * Math.PI * 2;
        const bx = cx + Math.cos(a) * (outerRadius - 10);
        const by = cy + Math.sin(a) * (outerRadius - 10);
        ctx.beginPath();
        ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? '#22d3ee' : '#e879f9';
        ctx.shadowColor = i % 2 === 0 ? '#06b6d4' : '#a855f7';
        ctx.shadowBlur = 8;
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      // Empty state wheel
      if (visibleSlices.length === 0) {
        const count = 8;
        const arc = (Math.PI * 2) / count;
        for (let i = 0; i < count; i++) {
          const start = angleRad + i * arc;
          const end = start + arc;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, wheelRadius, start, end);
          ctx.closePath();
          ctx.fillStyle = i % 2 === 0 ? '#160b30' : '#0f172a';
          ctx.fill();
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = 'rgba(168, 85, 247, 0.35)';
          ctx.stroke();

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(start + arc / 2);
          ctx.textAlign = 'right';
          ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
          ctx.font = '600 13px "Space Grotesk", sans-serif';
          ctx.fillText('OPEN SLOT', wheelRadius - 22, 5);
          ctx.restore();
        }
      } else {
        const count = visibleSlices.length;
        const arc = (Math.PI * 2) / count;

        const fontSize =
          count <= 8 ? 16 : count <= 14 ? 14 : count <= 24 ? 11.5 : count <= 36 ? 9.5 : 8.5;

        for (let i = 0; i < count; i++) {
          const slice = visibleSlices[i];
          const start = angleRad + i * arc;
          const end = start + arc;

          const isWinnerSlice =
            status === 'finished' &&
            revealWinner &&
            !isSpinning &&
            winnerUsername &&
            slice.username.toLowerCase() === winnerUsername.toLowerCase();

          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.arc(cx, cy, wheelRadius, start, end);
          ctx.closePath();

          ctx.fillStyle = isWinnerSlice
            ? '#f59e0b'
            : SEGMENT_PALETTE[i % SEGMENT_PALETTE.length];
          ctx.fill();

          // Inner sheen gradient for depth
          const grad = ctx.createRadialGradient(cx, cy, 42, cx, cy, wheelRadius);
          grad.addColorStop(0, 'rgba(0,0,0,0.45)');
          grad.addColorStop(0.55, 'rgba(255,255,255,0.06)');
          grad.addColorStop(1, 'rgba(0,0,0,0.18)');
          ctx.fillStyle = grad;
          ctx.fill();

          ctx.lineWidth = isWinnerSlice ? 3 : 1.5;
          ctx.strokeStyle = isWinnerSlice ? '#fef08a' : 'rgba(255,255,255,0.22)';
          ctx.stroke();

          // Participant username label
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(start + arc / 2);
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.font = `700 ${fontSize}px "Space Grotesk", sans-serif`;

          const maxChars = count <= 12 ? 16 : count <= 24 ? 13 : 10;
          const label =
            slice.username.length > maxChars
              ? `${slice.username.slice(0, maxChars - 1)}…`
              : slice.username;

          ctx.fillStyle = isWinnerSlice ? '#111827' : '#f8fafc';
          ctx.shadowColor = isWinnerSlice ? 'transparent' : 'rgba(0,0,0,0.8)';
          ctx.shadowBlur = 4;
          ctx.fillText(label, wheelRadius - 18, 0);
          ctx.restore();
        }
      }

      // Subtle inner ring
      ctx.beginPath();
      ctx.arc(cx, cy, 48, 0, Math.PI * 2);
      ctx.fillStyle = '#070410';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = bezelGrad;
      ctx.stroke();

      // Center core glow
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 13px "Space Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(status === 'finished' && revealWinner ? 'DONE' : 'LIVE', cx, cy - 5);
      ctx.fillStyle = '#22d3ee';
      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillText(`${participants.length} IN`, cx, cy + 11);

      ctx.restore();
    },
    [visibleSlices, participants.length, status, winnerUsername, isSpinning, revealWinner]
  );

  // Initial draw & redraw whenever participants update
  useEffect(() => {
    drawWheel(rotationRef.current);
  }, [drawWheel]);

  // Helper to get index currently sitting under the top pointer (-PI/2)
  const getSliceIndexAtPointer = useCallback(
    (angleRad: number) => {
      if (visibleSlices.length === 0) return -1;
      const pointerAngle = -Math.PI / 2;
      const arc = (Math.PI * 2) / visibleSlices.length;
      let normalized = (pointerAngle - angleRad) % (Math.PI * 2);
      if (normalized < 0) normalized += Math.PI * 2;
      return Math.floor(normalized / arc) % visibleSlices.length;
    },
    [visibleSlices.length]
  );

  /**
   * Animates the wheel deterministically so it lands dead-center on the server-selected winner.
   */
  const startSpinToWinner = useCallback(
    (targetUsername: string) => {
      if (visibleSlices.length === 0) {
        onSpinComplete?.(targetUsername);
        return;
      }

      if (rafRef.current) cancelAnimationFrame(rafRef.current);

      const winnerIndex = visibleSlices.findIndex(
        (p) => p.username.toLowerCase() === targetUsername.toLowerCase()
      );
      if (winnerIndex === -1) {
        onSpinComplete?.(targetUsername);
        return;
      }

      ensureAudioContext();
      setIsSpinning(true);

      const count = visibleSlices.length;
      const arc = (Math.PI * 2) / count;
      const pointerAngle = -Math.PI / 2;

      // Exact center angle for the target slice so the top pointer points right at it
      const sliceCenterLocal = winnerIndex * arc + arc / 2;
      // Add tiny natural visual offset inside the safe middle 45% of the slice
      const desiredAngleMod = (pointerAngle - sliceCenterLocal) % (Math.PI * 2);

      const currentAngle = rotationRef.current;
      const currentMod = currentAngle % (Math.PI * 2);
      let deltaToTarget = desiredAngleMod - currentMod;
      if (deltaToTarget < 0) deltaToTarget += Math.PI * 2;

      const fullSpins = 7 * Math.PI * 2;
      const totalDelta = fullSpins + deltaToTarget;
      const startAngle = currentAngle;
      const durationMs = 6400;
      const startTime = performance.now();
      lastSegmentRef.current = getSliceIndexAtPointer(startAngle);

      const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

      const step = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(elapsed / durationMs, 1);
        const eased = easeOutQuint(progress);
        const nextAngle = startAngle + totalDelta * eased;

        rotationRef.current = nextAngle;
        drawWheel(nextAngle);

        const segIdx = getSliceIndexAtPointer(nextAngle);
        if (segIdx !== lastSegmentRef.current && segIdx >= 0) {
          lastSegmentRef.current = segIdx;
          setHighlightedName(visibleSlices[segIdx]?.username ?? null);
          playTick();
        }

        if (progress < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          setIsSpinning(false);
          setHighlightedName(targetUsername);
          playWinChime();
          fireWinnerConfetti();
          onSpinComplete?.(targetUsername);
        }
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [visibleSlices, drawWheel, ensureAudioContext, getSliceIndexAtPointer, playTick, playWinChime, onSpinComplete]
  );

  // Trigger spin when parent increments spinTrigger with a server-confirmed winner
  useEffect(() => {
    if (spinTrigger > 0 && spinTrigger !== lastTriggerRef.current && winnerUsername) {
      lastTriggerRef.current = spinTrigger;
      startSpinToWinner(winnerUsername);
    }
  }, [spinTrigger, winnerUsername, startSpinToWinner]);

  // Cleanup animation frame on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <div className="flex flex-col items-center">
      {/* Pointer + Wheel Frame */}
      <div className="relative w-full max-w-[460px] sm:max-w-[520px] aspect-square flex items-center justify-center">
        {/* Ambient neon halo */}
        <div
          aria-hidden
          className={cn(
            'absolute inset-6 rounded-full blur-3xl transition-opacity duration-500 -z-10',
            isSpinning
              ? 'bg-gradient-to-tr from-neon-purple/60 via-neon-blue/50 to-neon-cyan/60 opacity-100 animate-pulse'
              : 'bg-gradient-to-tr from-neon-purple/35 via-neon-blue/25 to-neon-cyan/35 opacity-80'
          )}
        />

        {/* Top Pointer Needle */}
        <div className="absolute -top-2 sm:-top-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center pointer-events-none">
          <div className="w-0 h-0 border-l-[14px] border-r-[14px] border-t-[28px] border-l-transparent border-r-transparent border-t-amber-300 drop-shadow-[0_0_14px_rgba(251,191,36,0.9)]" />
          <div className="w-3 h-3 -mt-8 rounded-full bg-white shadow-[0_0_10px_#fff]" />
        </div>

        <canvas
          ref={canvasRef}
          className="w-full h-full drop-shadow-[0_18px_45px_rgba(0,0,0,0.85)]"
          aria-label="Live KLAR.GG Key Giveaway Spinning Wheel"
        />
      </div>

      {/* Live readout & Controls */}
      <div className="mt-4 w-full max-w-[520px] flex flex-wrap items-center justify-between gap-3 px-2">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-mono text-slate-300">
          {isSpinning && highlightedName ? (
            <span className="inline-flex items-center gap-2 text-neon-cyan font-semibold">
              <Sparkles className="w-4 h-4 animate-pulse" />
              Passing: {highlightedName}
            </span>
          ) : status === 'finished' && winnerUsername && revealWinner ? (
            <span className="inline-flex items-center gap-2 text-amber-300 font-semibold">
              Winner: {winnerUsername}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <Users className="w-4 h-4 text-neon-purple" />
              {participants.length === 0
                ? 'Be the first to claim a slot!'
                : `${participants.length} real player${participants.length === 1 ? '' : 's'} on the wheel`}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {status === 'finished' && winnerUsername && revealWinner && (
            <button
              type="button"
              disabled={isSpinning}
              onClick={() => startSpinToWinner(winnerUsername)}
              className="ghost-btn !py-1.5 !px-3 text-xs"
            >
              <Play className="w-3.5 h-3.5 text-neon-cyan" />
              {isSpinning ? 'Spinning…' : 'Replay Draw'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="inline-flex items-center justify-center p-2 rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:text-white hover:border-neon-purple/40 transition-colors"
            title={muted ? 'Unmute wheel sounds' : 'Mute wheel sounds'}
            aria-label={muted ? 'Unmute wheel sounds' : 'Mute wheel sounds'}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-neon-cyan" />}
          </button>
        </div>
      </div>

      {isWindowed && (
        <p className="mt-2 text-[11px] font-mono text-slate-400 text-center max-w-md">
          Showing {visibleSlices.length} spotlight segments for readability — all{' '}
          <span className="text-neon-cyan font-semibold">{participants.length}</span> eligible
          participants are included equally in the server CSPRNG draw.
        </p>
      )}
    </div>
  );
}
