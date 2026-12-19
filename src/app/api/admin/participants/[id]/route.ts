import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Participation } from '@/models/Participation';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { Giveaway } from '@/models/Giveaway';
import { participantActionSchema, stripDangerousKeys } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/security';
import { isValidObjectId } from '@/lib/utils';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const admin = await getCurrentUserFromRequest(req);
  if (!admin) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid participation ID.' }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = participantActionSchema.safeParse(stripDangerousKeys(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid action.' },
      { status: 400 }
    );
  }

  try {
    await connectDB();
    const entry = await Participation.findById(id);
    if (!entry) {
      return NextResponse.json({ error: 'Participation not found.' }, { status: 404 });
    }

    const giveaway = await Giveaway.findById(entry.giveawayId).select('status').lean();
    if (giveaway?.status === 'finished' && parsed.data.action === 'disqualify') {
      return NextResponse.json(
        { error: 'Cannot modify participation eligibility after the giveaway has already finished.' },
        { status: 400 }
      );
    }

    const reason = parsed.data.reason || '';

    if (parsed.data.action === 'flag') {
      entry.status = 'flagged';
      entry.flagReason = reason || 'Manually flagged by admin for review.';
      await entry.save();
      await AntiCheatEvent.create({
        type: 'ADMIN_FLAG',
        severity: 'medium',
        userId: entry.userId,
        giveawayId: entry.giveawayId,
        deviceIdHash: entry.deviceIdHash,
        ipHash: entry.ipHash,
        maskedIp: entry.maskedIp,
        details: `Admin ${admin.username} flagged "${entry.username}": ${entry.flagReason}`,
      });
    } else if (parsed.data.action === 'unflag' || parsed.data.action === 'reinstate') {
      entry.status = 'eligible';
      entry.flagReason = '';
      entry.disqualifiedBy = null;
      entry.disqualifiedAt = null;
      await entry.save();
      await AntiCheatEvent.create({
        type: 'ADMIN_REINSTATE',
        severity: 'low',
        userId: entry.userId,
        giveawayId: entry.giveawayId,
        deviceIdHash: entry.deviceIdHash,
        ipHash: entry.ipHash,
        maskedIp: entry.maskedIp,
        details: `Admin ${admin.username} reinstated "${entry.username}" as eligible.`,
      });
    } else if (parsed.data.action === 'disqualify') {
      entry.status = 'disqualified';
      entry.flagReason = reason || 'Disqualified by admin after anti-cheat review.';
      entry.disqualifiedBy = admin.id as unknown as typeof entry.disqualifiedBy;
      entry.disqualifiedAt = new Date();
      await entry.save();
      await AntiCheatEvent.create({
        type: 'ADMIN_DISQUALIFY',
        severity: 'high',
        userId: entry.userId,
        giveawayId: entry.giveawayId,
        deviceIdHash: entry.deviceIdHash,
        ipHash: entry.ipHash,
        maskedIp: entry.maskedIp,
        details: `Admin ${admin.username} disqualified "${entry.username}": ${entry.flagReason}`,
      });
    }

    return NextResponse.json({
      message: `Participant updated to ${entry.status}.`,
      participant: {
        id: entry._id.toString(),
        status: entry.status,
        flagReason: entry.flagReason,
      },
    });
  } catch (err: unknown) {
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      return NextResponse.json(
        { error: 'Another active account from this same device is already eligible in this giveaway.' },
        { status: 409 }
      );
    }
    console.error('Admin participant PATCH error:', err);
    return NextResponse.json({ error: 'Failed to update participant.' }, { status: 500 });
  }
}
