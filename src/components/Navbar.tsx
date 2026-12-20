'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Gamepad2,
  ShieldCheck,
  LayoutDashboard,
  LogOut,
  Menu,
  X,
  Trophy,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from './AuthProvider';
import { cn } from '@/lib/utils';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [open, setOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    toast.success('Signed out successfully.');
    setOpen(false);
    router.push('/');
    router.refresh();
  };

  const navLinks = [
    { href: '/', label: 'Giveaway', icon: Sparkles },
    { href: '/#winners', label: 'Winners', icon: Trophy },
    { href: '/#how-it-works', label: 'How It Works', icon: Gamepad2 },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-void/70 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-9 h-9 rounded-xl bg-neon-gradient p-[1.5px] shadow-glow-purple group-hover:scale-105 transition-transform">
            <div className="w-full h-full rounded-[10px] bg-cosmic flex items-center justify-center">
              <Gamepad2 className="w-5 h-5 text-neon-cyan" />
            </div>
          </div>
          <div className="leading-tight">
            <span className="font-display font-bold text-lg tracking-tight text-white">
              RUN<span className="neon-text">VAULT</span>
            </span>
            <span className="block text-[10px] font-mono tracking-[0.22em] text-slate-400 uppercase">
              KLAR.GG Key Giveaways
            </span>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1">
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors',
                  active
                    ? 'text-white bg-white/10'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                )}
              >
                <Icon className="w-4 h-4 text-neon-purple" />
                {item.label}
              </Link>
            );
          })}
          {user && (
            <Link
              href="/dashboard"
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors',
                pathname.startsWith('/dashboard')
                  ? 'text-white bg-white/10'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              )}
            >
              <LayoutDashboard className="w-4 h-4 text-neon-cyan" />
              Dashboard
            </Link>
          )}
          {user?.role === 'admin' && (
            <Link
              href="/admin"
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors',
                pathname.startsWith('/admin')
                  ? 'text-fuchsia-200 bg-fuchsia-500/20 border border-fuchsia-400/30'
                  : 'text-fuchsia-300 hover:text-fuchsia-200 hover:bg-fuchsia-500/10'
              )}
            >
              <ShieldCheck className="w-4 h-4" />
              Admin
            </Link>
          )}
        </nav>

        {/* Auth Actions */}
        <div className="hidden md:flex items-center gap-2.5">
          {loading ? (
            <div className="w-28 h-9 rounded-xl bg-white/5 animate-pulse" />
          ) : user ? (
            <>
              <div className="px-3 py-1.5 rounded-xl border border-white/10 bg-white/5 text-xs font-mono text-slate-200 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                {user.username}
              </div>
              <button
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-300 hover:text-white border border-white/10 hover:border-red-400/40 hover:bg-red-500/10 transition-all"
              >
                <LogOut className="w-4 h-4" />
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-200 hover:text-white hover:bg-white/5 transition-colors"
              >
                Log In
              </Link>
              <Link href="/register" className="neon-btn !py-2 !px-4 !text-sm">
                Sign Up
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          onClick={() => setOpen((v) => !v)}
          className="md:hidden p-2 rounded-lg border border-white/10 bg-white/5 text-slate-200"
          aria-label="Toggle navigation menu"
        >
          {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {open && (
        <div className="md:hidden border-t border-white/10 bg-obsidian/95 backdrop-blur-xl px-4 py-4 space-y-2">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="block px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/10"
            >
              {item.label}
            </Link>
          ))}
          {user ? (
            <>
              <Link
                href="/dashboard"
                onClick={() => setOpen(false)}
                className="block px-3 py-2.5 rounded-lg text-sm font-medium text-neon-cyan hover:bg-white/10"
              >
                Dashboard ({user.username})
              </Link>
              {user.role === 'admin' && (
                <Link
                  href="/admin"
                  onClick={() => setOpen(false)}
                  className="block px-3 py-2.5 rounded-lg text-sm font-medium text-fuchsia-300 hover:bg-fuchsia-500/10"
                >
                  Admin Panel
                </Link>
              )}
              <button
                onClick={handleLogout}
                className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-red-300 hover:bg-red-500/10"
              >
                Logout
              </button>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="ghost-btn !py-2.5 text-sm"
              >
                Log In
              </Link>
              <Link
                href="/register"
                onClick={() => setOpen(false)}
                className="neon-btn !py-2.5 text-sm"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
