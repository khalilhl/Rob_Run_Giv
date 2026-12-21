import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { User } from '@/models/User';
import { getDiscordGateStatus, getDiscordOAuthConfig } from '@/lib/discord';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    const status = await getDiscordGateStatus(user.id);
    return NextResponse.json(status);
  } catch (err) {
    console.error('Discord status error:', err);
    return NextResponse.json({ error: 'Unable to load Discord status.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    await connectDB();

    // Manual confirmation is only accepted when real OAuth verification is not configured.
    if (getDiscordOAuthConfig()) {
      return NextResponse.json(
        { error: 'Discord OAuth verification is enabled. Please verify with Discord.' },
        { status: 400 }
      );
    }

    await User.updateOne(
      { _id: user.id },
      { $set: { discordJoinConfirmedAt: new Date() } }
    );

    const status = await getDiscordGateStatus(user.id);
    return NextResponse.json({ message: 'Discord membership confirmed.', ...status });
  } catch (err) {
    console.error('Discord confirm error:', err);
    return NextResponse.json({ error: 'Unable to confirm Discord membership.' }, { status: 500 });
  }
}
