import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import {
  exchangeDiscordCode,
  fetchDiscordGuildIds,
  fetchDiscordProfile,
  getRequestOrigin,
  linkDiscordAccount,
} from '@/lib/discord';

export const dynamic = 'force-dynamic';

function redirectWith(req: NextRequest, result: string): NextResponse {
  const res = NextResponse.redirect(new URL(`/?discord=${result}`, req.url));
  res.cookies.set('rr_discord_state', '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return res;
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const storedState = req.cookies.get('rr_discord_state')?.value;

  if (!code || !state || !storedState || state !== storedState) {
    return redirectWith(req, 'error');
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.redirect(new URL('/login?next=/', req.url));
  }

  const redirectUri = `${getRequestOrigin(req)}/api/discord/callback`;
  const tokens = await exchangeDiscordCode(code, redirectUri);
  if (!tokens) {
    return redirectWith(req, 'error');
  }

  const [profile, guildIds] = await Promise.all([
    fetchDiscordProfile(tokens.accessToken),
    fetchDiscordGuildIds(tokens.accessToken),
  ]);

  if (!profile || !guildIds) {
    return redirectWith(req, 'error');
  }

  const { verified } = await linkDiscordAccount({
    userId: user.id,
    tokens,
    profile,
    guildIds,
  });

  return redirectWith(req, verified ? 'joined' : 'not_member');
}
