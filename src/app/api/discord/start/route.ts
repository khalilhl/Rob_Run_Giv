import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import {
  buildDiscordAuthorizeUrl,
  getDiscordOAuthConfig,
  getRequestOrigin,
} from '@/lib/discord';
import { generateOpaqueId } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.redirect(new URL('/login?next=/', req.url));
  }

  if (!getDiscordOAuthConfig()) {
    return NextResponse.redirect(new URL('/?discord=manual', req.url));
  }

  const state = generateOpaqueId(16);
  const redirectUri = `${getRequestOrigin(req)}/api/discord/callback`;

  let authorizeUrl: string;
  try {
    authorizeUrl = buildDiscordAuthorizeUrl(state, redirectUri);
  } catch {
    return NextResponse.redirect(new URL('/?discord=error', req.url));
  }

  const res = NextResponse.redirect(authorizeUrl);
  res.cookies.set('rr_discord_state', state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return res;
}
