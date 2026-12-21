import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { getDiscordGateStatus, getDiscordOAuthConfig } from '@/lib/discord';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const status = await getDiscordGateStatus(user.id, {
      forceRefresh: Boolean(getDiscordOAuthConfig()),
    });
    return NextResponse.json({
      message: status.verified
        ? 'Discord membership verified.'
        : 'You are not in the required Discord server yet.',
      ...status,
    });
  } catch (err) {
    console.error('Discord refresh error:', err);
    return NextResponse.json({ error: 'Unable to verify Discord membership.' }, { status: 500 });
  }
}
