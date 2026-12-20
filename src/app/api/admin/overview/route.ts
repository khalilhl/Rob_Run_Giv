import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { User } from '@/models/User';
import { Giveaway } from '@/models/Giveaway';
import { Participation } from '@/models/Participation';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { processExpiredGiveaways, serializeGiveaway } from '@/lib/giveaway-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await getCurrentUserFromRequest(req);
  if (!admin) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  try {
    await connectDB();
    await processExpiredGiveaways('auto-check');

    const [
      totalUsers,
      flaggedUsersCount,
      blockedUsersCount,
      totalGiveaways,
      activeGiveawaysCount,
      totalParticipations,
      flaggedParticipationsCount,
      disqualifiedCount,
      recentEventsCount,
      giveaways,
      users,
      participationCounts,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ isFlagged: true }),
      User.countDocuments({ isBlocked: true }),
      Giveaway.countDocuments(),
      Giveaway.countDocuments({ status: 'active' }),
      Participation.countDocuments(),
      Participation.countDocuments({ status: 'flagged' }),
      Participation.countDocuments({ status: 'disqualified' }),
      AntiCheatEvent.countDocuments({
        createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      }),
      Giveaway.find().sort({ createdAt: -1 }).limit(50).lean(),
      User.find()
        .select('_id username email role isFlagged flagReason isBlocked blockReason lastMaskedIp createdAt')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean(),
      Participation.aggregate([
        {
          $group: {
            _id: '$giveawayId',
            total: { $sum: 1 },
            eligible: {
              $sum: { $cond: [{ $ne: ['$status', 'disqualified'] }, 1, 0] },
            },
            flagged: {
              $sum: { $cond: [{ $eq: ['$status', 'flagged'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const userParticipationAgg = await Participation.aggregate([
      { $group: { _id: '$userId', count: { $sum: 1 } } },
    ]);
    const userCountMap = new Map<string, number>(
      userParticipationAgg.map((row) => [row._id.toString(), row.count])
    );

    const giveawayCountMap = new Map<
      string,
      { total: number; eligible: number; flagged: number }
    >(
      participationCounts.map((row) => [
        row._id.toString(),
        { total: row.total, eligible: row.eligible, flagged: row.flagged },
      ])
    );

    return NextResponse.json({
      stats: {
        totalUsers,
        flaggedUsersCount,
        blockedUsersCount,
        totalGiveaways,
        activeGiveawaysCount,
        finishedGiveawaysCount: Math.max(0, totalGiveaways - activeGiveawaysCount),
        totalParticipations,
        flaggedParticipationsCount,
        disqualifiedCount,
        recentEventsCount,
      },
      giveaways: giveaways.map((g) => ({
        ...serializeGiveaway(g),
        participantCounts: giveawayCountMap.get(g._id.toString()) ?? {
          total: 0,
          eligible: 0,
          flagged: 0,
        },
      })),
      users: users.map((u) => ({
        id: u._id.toString(),
        username: u.username,
        email: u.email,
        role: u.role,
        isFlagged: Boolean(u.isFlagged),
        flagReason: u.flagReason || '',
        isBlocked: Boolean(u.isBlocked),
        blockReason: u.blockReason || '',
        lastMaskedIp: u.lastMaskedIp || '—',
        participationsCount: userCountMap.get(u._id.toString()) ?? 0,
        createdAt: new Date(u.createdAt).toISOString(),
      })),
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    return NextResponse.json({ error: 'Failed to load admin overview.' }, { status: 500 });
  }
}
