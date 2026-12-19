import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Giveaway } from '@/models/Giveaway';
import { WinnerMessage } from '@/models/WinnerMessage';
import { User } from '@/models/User';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  try {
    await connectDB();

    const filter =
      user.role === 'admin'
        ? { status: 'finished', winnerId: { $ne: null } }
        : { status: 'finished', winnerId: user.id };

    const giveaways = await Giveaway.find(filter)
      .sort({ finishedAt: -1, createdAt: -1 })
      .select('_id title prizeDetails winnerId winnerUsername finishedAt endDate')
      .limit(50)
      .lean();

    if (giveaways.length === 0) {
      return NextResponse.json({ threads: [], totalUnread: 0 });
    }

    const giveawayIds = giveaways.map((g) => g._id);
    const winnerIds = Array.from(
      new Set(
        giveaways
          .map((g) => g.winnerId?.toString())
          .filter((id): id is string => Boolean(id))
      )
    );

    const [statsAgg, winnerUsers] = await Promise.all([
      WinnerMessage.aggregate([
        { $match: { giveawayId: { $in: giveawayIds } } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: '$giveawayId',
            messageCount: { $sum: 1 },
            unreadByAdmin: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$senderRole', 'winner'] }, { $eq: ['$readByAdmin', false] }] },
                  1,
                  0,
                ],
              },
            },
            unreadByWinner: {
              $sum: {
                $cond: [
                  { $and: [{ $eq: ['$senderRole', 'admin'] }, { $eq: ['$readByWinner', false] }] },
                  1,
                  0,
                ],
              },
            },
            lastBody: { $first: '$body' },
            lastSenderRole: { $first: '$senderRole' },
            lastSenderUsername: { $first: '$senderUsername' },
            lastMessageAt: { $first: '$createdAt' },
          },
        },
      ]),
      user.role === 'admin'
        ? User.find({ _id: { $in: winnerIds } })
            .select('_id email')
            .lean()
        : Promise.resolve([]),
    ]);

    const statMap = new Map(statsAgg.map((row) => [row._id.toString(), row]));
    const emailMap = new Map(winnerUsers.map((u) => [u._id.toString(), u.email]));

    let totalUnread = 0;

    const threads = giveaways.map((g) => {
      const id = g._id.toString();
      const s = statMap.get(id);
      const unreadCount =
        user.role === 'admin' ? (s?.unreadByAdmin ?? 0) : (s?.unreadByWinner ?? 0);
      totalUnread += unreadCount;

      return {
        giveawayId: id,
        giveawayTitle: g.title,
        prizeDetails: g.prizeDetails || '',
        winnerId: g.winnerId?.toString() ?? '',
        winnerUsername: g.winnerUsername || 'Winner',
        winnerEmail: user.role === 'admin' ? emailMap.get(g.winnerId?.toString() ?? '') || '' : undefined,
        finishedAt: new Date(g.finishedAt || g.endDate).toISOString(),
        messageCount: s?.messageCount ?? 0,
        unreadCount,
        lastMessage: s
          ? {
              body: s.lastBody as string,
              senderRole: s.lastSenderRole as 'admin' | 'winner',
              senderUsername: s.lastSenderUsername as string,
              createdAt: new Date(s.lastMessageAt).toISOString(),
            }
          : null,
      };
    });

    // Sort threads with unread messages and most recent activity first
    threads.sort((a, b) => {
      if (a.unreadCount > 0 && b.unreadCount === 0) return -1;
      if (b.unreadCount > 0 && a.unreadCount === 0) return 1;
      const aTime = new Date(a.lastMessage?.createdAt || a.finishedAt).getTime();
      const bTime = new Date(b.lastMessage?.createdAt || b.finishedAt).getTime();
      return bTime - aTime;
    });

    return NextResponse.json({ threads, totalUnread });
  } catch (err) {
    console.error('GET /api/chat/threads error:', err);
    return NextResponse.json({ error: 'Failed to load chat threads.' }, { status: 500 });
  }
}
