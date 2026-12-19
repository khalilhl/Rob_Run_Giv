import { NextResponse, type NextRequest } from 'next/server';
import {
  DEVICE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signDeviceToken,
  verifyDeviceToken,
  verifySessionToken,
} from '@/lib/jwt';

function createRandomHex(bytes = 24): string {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Protect dashboard and admin routes before rendering
  if (pathname.startsWith('/dashboard') || pathname.startsWith('/admin')) {
    const sessionToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const session = sessionToken ? await verifySessionToken(sessionToken) : null;

    if (!session) {
      const loginUrl = new URL('/login', req.url);
      loginUrl.searchParams.set('next', pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (pathname.startsWith('/admin') && session.role !== 'admin') {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }
  }

  const response = NextResponse.next();

  // Issue a signed HTTP-only device cookie on the visitor's first page load
  const existingDevice = req.cookies.get(DEVICE_COOKIE_NAME)?.value;
  const validDevice = existingDevice ? await verifyDeviceToken(existingDevice) : null;

  if (!validDevice) {
    try {
      const rawId = createRandomHex(24);
      const signed = await signDeviceToken(rawId);
      response.cookies.set(DEVICE_COOKIE_NAME, signed, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    } catch {
      // Missing secret in production should be caught by API routes; skip throwing in middleware
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Run on pages and dashboard/admin routes, skip static assets & Next internals
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
