import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { ServerConfigError } from './config-error';

const FALLBACK_DEV_SECRET = 'dev-only-insecure-secret-change-in-production-rrg';

export { ServerConfigError };

function getSecret(envName: 'JWT_SECRET' | 'DEVICE_SECRET'): string {
  const value = process.env[envName];
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === 'production') {
    throw new ServerConfigError(
      `Missing or weak ${envName} environment variable (min 16 characters).`
    );
  }
  return `${FALLBACK_DEV_SECRET}-${envName}`;
}

export function hmacHash(value: string, purpose: 'ip' | 'device' | 'ua' = 'device'): string {
  const secret = getSecret('DEVICE_SECRET');
  return crypto.createHmac('sha256', secret).update(`${purpose}:${value}`).digest('hex');
}

export function extractClientIp(req: NextRequest | Headers): string {
  const headers = req instanceof Headers ? req : req.headers;
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const cfIp = headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  return '127.0.0.1';
}

export function maskIp(ip: string): string {
  if (ip.includes(':')) {
    const parts = ip.split(':');
    return `${parts.slice(0, 2).join(':')}:****`;
  }
  const parts = ip.split('.');
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.*.*`;
  }
  return 'masked';
}

export function generateOpaqueId(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function verifyCsrfOrigin(req: NextRequest): boolean {
  const method = req.method.toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return true;

  const origin = req.headers.get('origin');
  const referer = req.headers.get('referer');
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host');

  if (!origin && !referer) {
    // Allow non-browser server-to-server calls only when they provide Authorization header (e.g., cron)
    if (req.headers.get('authorization')) return true;
    // Allow same-origin requests without Origin header only in development
    return process.env.NODE_ENV !== 'production';
  }

  const allowedHosts = new Set<string>();
  if (host) allowedHosts.add(host.toLowerCase());
  if (process.env.NEXT_PUBLIC_APP_URL) {
    try {
      allowedHosts.add(new URL(process.env.NEXT_PUBLIC_APP_URL).host.toLowerCase());
    } catch {
      // ignore invalid URL
    }
  }
  if (process.env.VERCEL_URL) {
    allowedHosts.add(process.env.VERCEL_URL.toLowerCase());
  }

  const candidate = origin || referer;
  if (!candidate) return false;
  try {
    const parsedHost = new URL(candidate).host.toLowerCase();
    return allowedHosts.has(parsedHost);
  } catch {
    return false;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
