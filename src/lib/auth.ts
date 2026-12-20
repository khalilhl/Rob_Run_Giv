import { cookies } from 'next/headers';
import type { NextRequest, NextResponse } from 'next/server';
import { connectDB } from './mongodb';
import { User, type UserRole } from '@/models/User';
import {
  DEVICE_COOKIE_NAME,
  DEVICE_DURATION_SECONDS,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_SECONDS,
  signDeviceToken,
  signSessionToken,
  verifyDeviceToken,
  verifySessionToken,
  type SessionPayload,
} from './jwt';

export {
  DEVICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signDeviceToken,
  signSessionToken,
  verifyDeviceToken,
  verifySessionToken,
  type SessionPayload,
};

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function setDeviceCookie(res: NextResponse, signedToken: string): void {
  res.cookies.set(DEVICE_COOKIE_NAME, signedToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DEVICE_DURATION_SECONDS,
  });
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isFlagged: boolean;
  flagReason?: string;
  createdAt: Date;
}

/**
 * Verifies the session JWT cookie AND loads the fresh user record from MongoDB
 * so role changes, deletions, and flags take effect immediately.
 */
export async function getCurrentUserFromRequest(req: NextRequest): Promise<AuthUser | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  await connectDB();
  const user = await User.findById(payload.userId)
    .select('_id username email role isFlagged flagReason isBlocked createdAt')
    .lean();
  if (!user || user.isBlocked) return null;

  return {
    id: user._id.toString(),
    username: user.username,
    email: user.email,
    role: user.role,
    isFlagged: Boolean(user.isFlagged),
    flagReason: user.flagReason,
    createdAt: user.createdAt,
  };
}

export async function getCurrentUserFromCookies(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  await connectDB();
  const user = await User.findById(payload.userId)
    .select('_id username email role isFlagged flagReason isBlocked createdAt')
    .lean();
  if (!user || user.isBlocked) return null;

  return {
    id: user._id.toString(),
    username: user.username,
    email: user.email,
    role: user.role,
    isFlagged: Boolean(user.isFlagged),
    flagReason: user.flagReason,
    createdAt: user.createdAt,
  };
}
