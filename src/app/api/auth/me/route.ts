import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Participation } from '@/models/Participation';
import { Giveaway } from '@/models/Giveaway';
import { processExpiredGiveaways } from '@/lib/giveaway-service';

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ user: null, participations: [] });
    }

    await connectDB();
    await processExpiredGiveaways('auto-check');

    const participations = await Participation.find({ userId: user.id })
      .sort({ joinedAt: -1 })
      .limit(25)
      .lean();

    const giveawayIds = participations.map((p) => p.giveawayId);
    const giveaways = await Giveaway.find({ _id: { $in: giveawayIds } })
      .select('_id title status endDate startDate winnerId winnerUsername prizeDetails')
      .lean();

    const giveawayMap = new Map(giveaways.map((g) => [g._id.toString(), g]));

    const enriched = participations.map((p) => {
      const g = giveawayMap.get(p.giveawayId.toString());
      return {
        id: p._id.toString(),
        giveawayId: p.giveawayId.toString(),
        giveawayTitle: g?.title ?? 'Giveaway',
        giveawayStatus: g?.status ?? 'finished',
        prizeDetails: g?.prizeDetails ?? '',
        endDate: g?.endDate ? new Date(g.endDate).toISOString() : null,
        isWinner: g?.winnerId ? g.winnerId.toString() === user.id : false,
        winnerUsername: g?.winnerUsername ?? null,
        status: p.status,
        joinedAt: new Date(p.joinedAt).toISOString(),
      };
    });

    return NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
      participations: enriched,
    });
  } catch (err) {
    console.error('Auth me error:', err);
    return NextResponse.json({ error: 'Unable to load session.' }, { status: 500 });
  }
}
