import { NextResponse, type NextRequest } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { Giveaway } from '@/models/Giveaway';
import { Participation } from '@/models/Participation';
import { processExpiredGiveaways, serializeGiveaway } from '@/lib/giveaway-service';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { createGiveawaySchema, stripDangerousKeys } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/security';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await connectDB();
    await processExpiredGiveaways('auto-check');

    const user = await getCurrentUserFromRequest(req);

    // Get latest active giveaway, or fall back to most recently finished giveaway
    let featured = await Giveaway.findOne({ status: 'active' }).sort({ createdAt: -1 }).lean();
    if (!featured) {
      featured = await Giveaway.findOne().sort({ createdAt: -1 }).lean();
    }

    let participants: { id: string; username: string; joinedAt: string; status: string }[] = [];
    let userHasJoined = false;
    let userParticipationStatus: string | null = null;

    if (featured) {
      const entries = await Participation.find({
        giveawayId: featured._id,
        status: { $in: ['eligible', 'flagged'] },
      })
        .sort({ joinedAt: 1, _id: 1 })
        .select('_id userId username joinedAt status')
        .lean();

      participants = entries.map((e) => ({
        id: e._id.toString(),
        username: e.username,
        joinedAt: new Date(e.joinedAt).toISOString(),
        status: e.status,
      }));

      if (user) {
        const myEntry = await Participation.findOne({
          giveawayId: featured._id,
          userId: user.id,
        })
          .select('status')
          .lean();
        if (myEntry) {
          userHasJoined = true;
          userParticipationStatus = myEntry.status;
        }
      }
    }

    const recentWinnersDocs = await Giveaway.find({
      status: 'finished',
      winnerUsername: { $ne: null },
    })
      .sort({ finishedAt: -1, createdAt: -1 })
      .limit(12)
      .lean();

    const recentWinners = recentWinnersDocs.map((g) => ({
      id: g._id.toString(),
      title: g.title,
      prizeDetails: g.prizeDetails,
      winnerUsername: g.winnerUsername,
      finishedAt: g.finishedAt ? new Date(g.finishedAt).toISOString() : new Date(g.endDate).toISOString(),
      eligibleCount: g.drawAudit?.eligibleCount ?? 0,
      seedHash: g.drawAudit?.seedHash ?? null,
    }));

    return NextResponse.json({
      featuredGiveaway: featured ? serializeGiveaway(featured) : null,
      participants,
      participantCount: participants.length,
      userHasJoined,
      userParticipationStatus,
      recentWinners,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    console.error('GET /api/giveaways error:', err);
    return NextResponse.json(
      { error: 'Unable to load giveaway data. Check database configuration.' },
      { status: 500 }
    );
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
  if (user.role !== 'admin') {
    return NextResponse.json({ error: 'Administrator privileges required.' }, { status: 403 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = createGiveawaySchema.safeParse(stripDangerousKeys(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid giveaway input.' },
      { status: 400 }
    );
  }

  try {
    await connectDB();
    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + parsed.data.durationHours * 60 * 60 * 1000);

    const created = await Giveaway.create({
      title: parsed.data.title,
      description: parsed.data.description,
      prizeDetails: parsed.data.prizeDetails,
      startDate,
      endDate,
      status: 'active',
      createdBy: user.id,
    });

    return NextResponse.json(
      {
        message: 'Giveaway created successfully!',
        giveaway: serializeGiveaway(created),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/giveaways error:', err);
    return NextResponse.json({ error: 'Failed to create giveaway.' }, { status: 500 });
  }
}
