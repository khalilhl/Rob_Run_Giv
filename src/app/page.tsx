import React from 'react';
import { connectDB } from '@/lib/mongodb';
import { Giveaway } from '@/models/Giveaway';
import { Participation } from '@/models/Participation';
import { processExpiredGiveaways, serializeGiveaway } from '@/lib/giveaway-service';
import { getCurrentUserFromCookies } from '@/lib/auth';
import { GiveawayClient, type RecentWinnerItem } from '@/components/GiveawayClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const serverTimeIso = new Date().toISOString();

  if (!process.env.MONGODB_URI) {
    return (
      <GiveawayClient
        initialGiveaway={null}
        initialParticipants={[]}
        initialUserHasJoined={false}
        initialRecentWinners={[]}
        serverTimeIso={serverTimeIso}
        dbConfigMissing
      />
    );
  }

  try {
    await connectDB();
    await processExpiredGiveaways('auto-check');

    const user = await getCurrentUserFromCookies();

    let featured = await Giveaway.findOne({ status: 'active' }).sort({ createdAt: -1 }).lean();
    if (!featured) {
      featured = await Giveaway.findOne().sort({ createdAt: -1 }).lean();
    }

    let participants: { id: string; username: string; joinedAt: string; status: string }[] = [];
    let userHasJoined = false;

    if (featured) {
      const entries = await Participation.find({
        giveawayId: featured._id,
        status: { $in: ['eligible', 'flagged'] },
      })
        .sort({ joinedAt: 1, _id: 1 })
        .select('_id username joinedAt status')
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
          .select('_id')
          .lean();
        userHasJoined = Boolean(myEntry);
      }
    }

    const winnersDocs = await Giveaway.find({
      status: 'finished',
      winnerUsername: { $ne: null },
    })
      .sort({ finishedAt: -1, createdAt: -1 })
      .limit(12)
      .lean();

    const recentWinners: RecentWinnerItem[] = winnersDocs.map((g) => ({
      id: g._id.toString(),
      title: g.title,
      prizeDetails: g.prizeDetails || '',
      winnerUsername: g.winnerUsername || '',
      finishedAt: g.finishedAt
        ? new Date(g.finishedAt).toISOString()
        : new Date(g.endDate).toISOString(),
      eligibleCount: g.drawAudit?.eligibleCount ?? 0,
      seedHash: g.drawAudit?.seedHash ?? null,
    }));

    return (
      <GiveawayClient
        initialGiveaway={featured ? serializeGiveaway(featured) : null}
        initialParticipants={participants}
        initialUserHasJoined={userHasJoined}
        initialRecentWinners={recentWinners}
        serverTimeIso={serverTimeIso}
      />
    );
  } catch (err) {
    console.error('HomePage load error:', err);
    return (
      <GiveawayClient
        initialGiveaway={null}
        initialParticipants={[]}
        initialUserHasJoined={false}
        initialRecentWinners={[]}
        serverTimeIso={serverTimeIso}
        dbConfigMissing
      />
    );
  }
}
