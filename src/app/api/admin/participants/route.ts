import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Participation } from '@/models/Participation';
import { User } from '@/models/User';
import { Giveaway } from '@/models/Giveaway';
import { isValidObjectId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await getCurrentUserFromRequest(req);
  if (!admin) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const giveawayId = searchParams.get('giveawayId');
  const status = searchParams.get('status');

  const filter: Record<string, unknown> = {};
  if (giveawayId && giveawayId !== 'all') {
    if (!isValidObjectId(giveawayId)) {
      return NextResponse.json({ error: 'Invalid giveawayId filter.' }, { status: 400 });
    }
    filter.giveawayId = giveawayId;
  }
  if (status && ['eligible', 'flagged', 'disqualified'].includes(status)) {
    filter.status = status;
  }

  try {
    await connectDB();

    const rows = await Participation.find(filter)
      .sort({ joinedAt: -1 })
      .limit(300)
      .lean();

    const userIds = Array.from(new Set(rows.map((r) => r.userId.toString())));
    const giveawayIds = Array.from(new Set(rows.map((r) => r.giveawayId.toString())));

    const [users, giveaways] = await Promise.all([
      User.find({ _id: { $in: userIds } })
        .select('_id email isFlagged')
        .lean(),
      Giveaway.find({ _id: { $in: giveawayIds } })
        .select('_id title status winnerId')
        .lean(),
    ]);

    const userMap = new Map(users.map((u) => [u._id.toString(), u]));
    const giveawayMap = new Map(giveaways.map((g) => [g._id.toString(), g]));

    return NextResponse.json({
      participants: rows.map((p) => {
        const u = userMap.get(p.userId.toString());
        const g = giveawayMap.get(p.giveawayId.toString());
        return {
          id: p._id.toString(),
          userId: p.userId.toString(),
          username: p.username,
          email: u?.email ?? '—',
          userIsFlagged: Boolean(u?.isFlagged),
          giveawayId: p.giveawayId.toString(),
          giveawayTitle: g?.title ?? '—',
          giveawayStatus: g?.status ?? 'finished',
          isWinner: g?.winnerId ? g.winnerId.toString() === p.userId.toString() : false,
          deviceHashShort: p.deviceIdHash.slice(0, 10),
          ipHashShort: p.ipHash.slice(0, 10),
          maskedIp: p.maskedIp || 'masked',
          status: p.status,
          flagReason: p.flagReason || '',
          joinedAt: new Date(p.joinedAt).toISOString(),
        };
      }),
    });
  } catch (err) {
    console.error('Admin participants GET error:', err);
    return NextResponse.json({ error: 'Failed to load participants.' }, { status: 500 });
  }
}
