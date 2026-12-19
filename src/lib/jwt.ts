import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '@/models/User';
import { ServerConfigError } from './config-error';

export const SESSION_COOKIE_NAME = 'rr_session';
export const DEVICE_COOKIE_NAME = 'rr_device_id';

export const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const DEVICE_DURATION_SECONDS = 60 * 60 * 24 * 365; // 1 year

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

function getJwtKey(secretName: 'JWT_SECRET' | 'DEVICE_SECRET'): Uint8Array {
  const raw = process.env[secretName];
  if (raw && raw.length >= 16) {
    return new TextEncoder().encode(raw);
  }
  if (process.env.NODE_ENV === 'production') {
    throw new ServerConfigError(`Missing or weak ${secretName} environment variable.`);
  }
  return new TextEncoder().encode(
    `dev-only-insecure-secret-change-in-production-rrg-${secretName}`
  );
}

export interface SessionPayload {
  userId: string;
  username: string;
  role: UserRole;
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({
    sub: payload.userId,
    username: payload.username,
    role: payload.role,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getJwtKey('JWT_SECRET'));
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey('JWT_SECRET'), {
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || !OBJECT_ID_REGEX.test(payload.sub)) return null;
    if (typeof payload.username !== 'string') return null;
    const role: UserRole = payload.role === 'admin' ? 'admin' : 'user';
    return { userId: payload.sub, username: payload.username, role };
  } catch {
    return null;
  }
}

export async function signDeviceToken(rawDeviceId: string): Promise<string> {
  return new SignJWT({ did: rawDeviceId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${DEVICE_DURATION_SECONDS}s`)
    .sign(getJwtKey('DEVICE_SECRET'));
}

export async function verifyDeviceToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey('DEVICE_SECRET'), {
      algorithms: ['HS256'],
    });
    if (typeof payload.did !== 'string' || payload.did.length < 16) return null;
    return payload.did;
  } catch {
    return null;
  }
}
