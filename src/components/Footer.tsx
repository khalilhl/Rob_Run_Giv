import React from 'react';
import Link from 'next/link';
import { Gamepad2, ShieldCheck, MessageCircle, Youtube, Share2, Globe } from 'lucide-react';

export function Footer() {
  const discord = process.env.NEXT_PUBLIC_SOCIAL_DISCORD || '#';
  const youtube = process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE || '#';
  const tiktok = process.env.NEXT_PUBLIC_SOCIAL_TIKTOK || '#';
  const xUrl = process.env.NEXT_PUBLIC_SOCIAL_X || '#';

  const socials = [
    { name: 'Discord', href: discord, icon: MessageCircle },
    { name: 'YouTube', href: youtube, icon: Youtube },
    { name: 'TikTok', href: tiktok, icon: Share2 },
    { name: 'X / Twitter', href: xUrl, icon: Globe },
  ];

  return (
    <footer className="mt-20 border-t border-white/10 bg-void/80 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
          <div>
            <Link href="/" className="inline-flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-neon-gradient p-[1.5px]">
                <div className="w-full h-full rounded-[10px] bg-cosmic flex items-center justify-center">
                  <Gamepad2 className="w-5 h-5 text-neon-cyan" />
                </div>
              </div>
              <span className="font-display font-bold text-lg text-white">
                RUN<span className="neon-text">VAULT</span>
              </span>
            </Link>
            <p className="mt-3 text-sm text-slate-400 max-w-sm leading-relaxed">
              Dedicated 48-hour giveaways of paid KLAR.GG keys — completely free. Every winner is drawn on the
              server with cryptographically secure randomness and protected by anti-cheat
              device verification.
            </p>
          </div>

          <div className="flex flex-col gap-2 text-sm">
            <h3 className="font-display font-semibold text-white mb-1">Navigation</h3>
            <Link href="/" className="text-slate-400 hover:text-neon-cyan transition-colors">
              Live Giveaway Wheel
            </Link>
            <Link
              href="/#winners"
              className="text-slate-400 hover:text-neon-cyan transition-colors"
            >
              Latest Winners
            </Link>
            <Link
              href="/dashboard"
              className="text-slate-400 hover:text-neon-cyan transition-colors"
            >
              User Dashboard
            </Link>
            <Link
              href="/register"
              className="text-slate-400 hover:text-neon-cyan transition-colors"
            >
              Create Free Account
            </Link>
          </div>

          <div>
            <h3 className="font-display font-semibold text-white mb-3">Community</h3>
            <div className="flex flex-wrap gap-2.5">
              {socials.map((s) => {
                const Icon = s.icon;
                return (
                  <a
                    key={s.name}
                    href={s.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-white/10 bg-white/5 text-xs font-medium text-slate-300 hover:text-white hover:border-neon-purple/50 hover:bg-neon-purple/10 transition-all"
                  >
                    <Icon className="w-4 h-4 text-neon-cyan" />
                    {s.name}
                  </a>
                );
              })}
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs text-slate-500">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              Server-side CSPRNG draws • One entry per device
            </div>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>© {new Date().getFullYear()} RunVault Giveaways. Not affiliated with KLAR.GG.</span>
          <span className="font-mono">48H AUTOMATED DRAWS</span>
        </div>
      </div>
    </footer>
  );
}
