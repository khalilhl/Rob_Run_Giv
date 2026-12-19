'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatRelativeCountdown } from '@/lib/utils';

interface CountdownTimerProps {
  endDate: string;
  serverTimeOffsetMs?: number;
  status: 'active' | 'finished';
  onExpire?: () => void;
}

export function CountdownTimer({
  endDate,
  serverTimeOffsetMs = 0,
  status,
  onExpire,
}: CountdownTimerProps) {
  const [mounted, setMounted] = useState(false);
  const [time, setTime] = useState(() =>
    formatRelativeCountdown(endDate, Date.now() + serverTimeOffsetMs)
  );
  const firedRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    firedRef.current = false;
  }, [endDate]);

  useEffect(() => {
    if (status === 'finished') {
      setTime({ totalMs: 0, ended: true, days: 0, hours: 0, minutes: 0, seconds: 0 });
      return;
    }

    const tick = () => {
      const next = formatRelativeCountdown(endDate, Date.now() + serverTimeOffsetMs);
      setTime(next);
      if (next.ended && !firedRef.current) {
        firedRef.current = true;
        onExpire?.();
      }
    };

    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [endDate, serverTimeOffsetMs, status, onExpire]);

  const blocks = [
    { label: 'DAYS', value: mounted ? String(time.days).padStart(2, '0') : '--' },
    { label: 'HOURS', value: mounted ? String(time.hours).padStart(2, '0') : '--' },
    { label: 'MINUTES', value: mounted ? String(time.minutes).padStart(2, '0') : '--' },
    { label: 'SECONDS', value: mounted ? String(time.seconds).padStart(2, '0') : '--' },
  ];

  return (
    <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
      {blocks.map((b) => (
        <div
          key={b.label}
          className="relative rounded-2xl border border-white/10 bg-obsidian/80 backdrop-blur-md px-2 py-3 sm:py-4 text-center overflow-hidden shadow-glass"
        >
          <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-neon-purple via-neon-blue to-neon-cyan opacity-75" />
          <div className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums tracking-wider">
            {b.value}
          </div>
          <div className="mt-1 text-[10px] sm:text-[11px] font-display font-semibold tracking-[0.18em] text-slate-400">
            {b.label}
          </div>
        </div>
      ))}
    </div>
  );
}
