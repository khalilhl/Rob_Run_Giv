import Link from 'next/link';
import { Gamepad2, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-[65vh] flex items-center justify-center px-4">
      <div className="glass-card p-10 text-center max-w-md w-full">
        <Gamepad2 className="w-12 h-12 text-neon-purple mx-auto mb-4" />
        <h1 className="font-display text-5xl font-extrabold neon-text">404</h1>
        <p className="mt-2 text-slate-300 text-sm">
          This arena does not exist or the giveaway link has moved.
        </p>
        <Link href="/" className="neon-btn mt-6 text-sm !py-2.5 !px-5">
          <ArrowLeft className="w-4 h-4" />
          Back to Giveaway
        </Link>
      </div>
    </div>
  );
}
