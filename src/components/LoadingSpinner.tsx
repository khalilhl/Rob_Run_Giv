import React from 'react';
import { Gamepad2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading arena...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4">
      <div className="relative w-16 h-16">
        <div className="absolute inset-0 rounded-full border-2 border-neon-purple/25" />
        <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-neon-cyan border-r-neon-purple animate-spin" />
        <div className="absolute inset-2 rounded-full bg-cosmic/90 flex items-center justify-center">
          <Gamepad2 className="w-6 h-6 text-neon-purple animate-pulse" />
        </div>
      </div>
      <p className="text-sm font-mono tracking-wider text-slate-400 uppercase">{label}</p>
    </div>
  );
}
