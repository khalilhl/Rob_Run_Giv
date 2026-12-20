import type { Metadata } from 'next';
import { Inter, Space_Grotesk, JetBrains_Mono } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';
import { AuthProvider } from '@/components/AuthProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'RunVault — Free Paid KLAR.GG Key Giveaways',
  description:
    'Enter 48-hour giveaways for paid KLAR.GG keys — 100% free. Live participant spinning wheel, cryptographically fair server-side winner selection, and anti-cheat protection.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex flex-col min-h-screen relative">
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 bg-grid-pattern cyber-grid opacity-60 -z-10"
        />
        <AuthProvider>
          <Navbar />
          <main className="flex-1 w-full">{children}</main>
          <Footer />
        </AuthProvider>
        <Toaster
          position="top-right"
          theme="dark"
          richColors
          toastOptions={{
            style: {
              background: 'rgba(14, 7, 32, 0.92)',
              border: '1px solid rgba(168, 85, 247, 0.35)',
              backdropFilter: 'blur(12px)',
              color: '#f1f5f9',
            },
          }}
        />
      </body>
    </html>
  );
}
