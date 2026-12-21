import { NextResponse, type NextRequest } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { Giveaway } from '@/models/Giveaway';
import { Participation } from '@/models/Participation';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { finalizeGiveawayAtomic } from '@/lib/giveaway-service';
import {
  attachDeviceCookieIfNew,
  evaluateJoinAntiCheat,
  recordDeviceForUser,
  resolveClientIdentity,
} from '@/lib/anticheat';
import { checkRateLimit } from '@/lib/rateLimit';
import { getBlockStatus, recordBlockedAttempt } from '@/lib/blocking';
import { getDiscordGateStatus } from '@/lib/discord';
import { verifyCsrfOrigin } from '@/lib/security';
import { isValidObjectId } from '@/lib/utils';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json(
      { error: 'Please log in or create an account to join this giveaway.' },
      { status: 401 }
    );
  }

  const { id: giveawayId } = await context.params;
  if (!isValidObjectId(giveawayId)) {
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  const identity = await resolveClientIdentity(req);

  const rl = await checkRateLimit(`join:${user.id}`, 10, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please slow down and try again.' },
      { status: 429 }
    );
  }

  try {
    await connectDB();

    const blockStatus = await getBlockStatus(identity.deviceIdHash, identity.ipHash);
    if (blockStatus.blocked) {
      await recordBlockedAttempt({
        deviceIdHash: identity.deviceIdHash,
        ipHash: identity.ipHash,
        maskedIp: identity.maskedIp,
        reason: blockStatus.reason,
        path: `join:${giveawayId}`,
      });
      const blockedRes = NextResponse.json(
        { error: blockStatus.reason || 'This device or network has been blocked.' },
        { status: 403 }
      );
      attachDeviceCookieIfNew(blockedRes, identity);
      return blockedRes;
    }

    const giveaway = await Giveaway.findById(giveawayId);
    if (!giveaway) {
      return NextResponse.json({ error: 'Giveaway not found.' }, { status: 404 });
    }

    // Automatically finalize if past 48h endDate
    if (giveaway.status === 'active' && giveaway.endDate.getTime() <= Date.now()) {
      await finalizeGiveawayAtomic(giveawayId, 'auto-check');
      return NextResponse.json(
        { error: 'This giveaway has ended!' },
        { status: 400 }
      );
    }

    if (giveaway.status !== 'active') {
      return NextResponse.json(
        { error: 'This giveaway has ended!' },
        { status: 400 }
      );
    }

    // Check if user already joined
    const existing = await Participation.findOne({
      userId: user.id,
      giveawayId,
    }).lean();

    if (existing) {
      return NextResponse.json(
        { error: 'You have already joined this giveaway!' },
        { status: 409 }
      );
    }

    // Discord membership gate: users must be in the required server to enter.
    if (user.role !== 'admin') {
      const discord = await getDiscordGateStatus(user.id);
      if (!discord.verified) {
        return NextResponse.json(
          {
            error:
              discord.mode === 'manual'
                ? 'Join our Discord server and confirm your membership to enter this giveaway.'
                : 'Join our Discord server and verify your membership to enter this giveaway.',
            code: 'DISCORD_REQUIRED',
            discordInviteUrl: discord.inviteUrl,
            discordOAuthEnabled: discord.oauthEnabled,
          },
          { status: 403 }
        );
      }
    }

    // Run server-side anti-cheat checks (device uniqueness + shared IP flagging)
    await recordDeviceForUser(user.id, identity);
    const antiCheat = await evaluateJoinAntiCheat(
      user.id,
      user.username,
      giveawayId,
      identity
    );

    if (antiCheat.blocked) {
      const res = NextResponse.json(
        { error: antiCheat.errorMessage || 'Entry blocked by anti-cheat verification.' },
        { status: 403 }
      );
      attachDeviceCookieIfNew(res, identity);
      return res;
    }

    await Participation.create({
      userId: user.id,
      giveawayId,
      username: user.username,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      status: antiCheat.status,
      flagReason: antiCheat.flagReason,
      joinedAt: new Date(),
    });

    const participantCount = await Participation.countDocuments({
      giveawayId,
      status: { $in: ['eligible', 'flagged'] },
    });

    const res = NextResponse.json(
      {
        message: 'Successfully joined the giveaway! Your username is now on the wheel.',
        participantCount,
        participationStatus: antiCheat.status,
      },
      { status: 201 }
    );
    attachDeviceCookieIfNew(res, identity);
    return res;
  } catch (err: unknown) {
    const mongoErr = err as { code?: number; keyPattern?: Record<string, unknown> };
    if (mongoErr?.code === 11000) {
      if (mongoErr.keyPattern?.deviceIdHash) {
        return NextResponse.json(
          {
            error:
              'A participant has already joined this giveaway from this device. Only one entry per device is allowed.',
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: 'You have already joined this giveaway!' },
        { status: 409 }
      );
    }
    console.error('Join giveaway error:', err);
    return NextResponse.json(
      { error: 'Failed to join giveaway. Please try again.' },
      { status: 500 }
    );
  }
}
