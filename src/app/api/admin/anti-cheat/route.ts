import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Device } from '@/models/Device';
import { User } from '@/models/User';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { Participation } from '@/models/Participation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const admin = await getCurrentUserFromRequest(req);
  if (!admin) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  try {
    await connectDB();

    // 1. Detect devices linked to 2+ distinct accounts
    const multiAccountDevices = await Device.aggregate([
      {
        $group: {
          _id: '$deviceIdHash',
          userIds: { $addToSet: '$userId' },
          lastSeen: { $max: '$lastSeen' },
          maskedIps: { $addToSet: '$maskedIp' },
        },
      },
      { $addFields: { accountCount: { $size: '$userIds' } } },
      { $match: { accountCount: { $gte: 2 } } },
      { $sort: { accountCount: -1, lastSeen: -1 } },
      { $limit: 50 },
    ]);

    // 2. Detect shared IP hashes linked to 2+ distinct accounts
    const sharedIps = await User.aggregate([
      { $match: { lastIpHash: { $exists: true, $ne: null } } },
      {
        $group: {
          _id: '$lastIpHash',
          userIds: { $addToSet: '$_id' },
          maskedIp: { $first: '$lastMaskedIp' },
          latestAccount: { $max: '$createdAt' },
        },
      },
      { $addFields: { accountCount: { $size: '$userIds' } } },
      { $match: { accountCount: { $gte: 2 } } },
      { $sort: { accountCount: -1, latestAccount: -1 } },
      { $limit: 50 },
    ]);

    // Collect all referenced user IDs to hydrate usernames/emails
    const allUserIds = new Set<string>();
    for (const d of multiAccountDevices) {
      for (const uid of d.userIds) allUserIds.add(uid.toString());
    }
    for (const ip of sharedIps) {
      for (const uid of ip.userIds) allUserIds.add(uid.toString());
    }

    const [hydratedUsers, flaggedUsers, recentEvents, flaggedParticipations, blockedUsers] =
      await Promise.all([
        User.find({ _id: { $in: Array.from(allUserIds) } })
          .select('_id username email isFlagged flagReason isBlocked blockReason createdAt')
          .lean(),
        User.find({ isFlagged: true, isBlocked: { $ne: true } })
          .select('_id username email flagReason isBlocked blockReason lastMaskedIp lastDeviceIdHash createdAt')
          .sort({ createdAt: -1 })
          .limit(50)
          .lean(),
        AntiCheatEvent.find().sort({ createdAt: -1 }).limit(80).lean(),
        Participation.find({ status: 'flagged' })
          .sort({ joinedAt: -1 })
          .limit(50)
          .lean(),
        User.find({ isBlocked: true }).select('_id').lean(),
      ]);

    const blockedUserIds = new Set(blockedUsers.map((u) => u._id.toString()));

    const userMap = new Map(
      hydratedUsers.map((u) => [
        u._id.toString(),
        {
          id: u._id.toString(),
          username: u.username,
          email: u.email,
          isFlagged: Boolean(u.isFlagged),
          flagReason: u.flagReason || '',
          isBlocked: Boolean(u.isBlocked),
          blockReason: u.blockReason || '',
          createdAt: new Date(u.createdAt).toISOString(),
        },
      ])
    );

    type ClusterAccount = NonNullable<ReturnType<typeof userMap.get>>;

    // Blocked accounts are already handled: hide them from review clusters so a
    // fully-blocked device/IP disappears from the admin list.
    const activeAccounts = (userIds: { toString: () => string }[]): ClusterAccount[] =>
      userIds
        .map((uid) => userMap.get(uid.toString()))
        .filter((account): account is ClusterAccount => account !== undefined && !account.isBlocked);

    const reviewDeviceClusters = multiAccountDevices
      .map((d) => ({
        deviceIdHash: String(d._id),
        deviceHashShort: String(d._id).slice(0, 12),
        maskedIps: d.maskedIps as string[],
        lastSeen: new Date(d.lastSeen).toISOString(),
        accounts: activeAccounts(d.userIds as { toString: () => string }[]),
      }))
      .filter((d) => d.accounts.length >= 2)
      .map((d) => ({ ...d, accountCount: d.accounts.length }));

    const reviewSharedIps = sharedIps
      .map((ip) => ({
        ipHash: String(ip._id),
        ipHashShort: String(ip._id).slice(0, 12),
        maskedIp: (ip.maskedIp as string) || 'masked',
        latestAccount: new Date(ip.latestAccount).toISOString(),
        accounts: activeAccounts(ip.userIds as { toString: () => string }[]),
      }))
      .filter((ip) => ip.accounts.length >= 2)
      .map((ip) => ({ ...ip, accountCount: ip.accounts.length }));

    return NextResponse.json({
      multiAccountDevices: reviewDeviceClusters,
      sharedIps: reviewSharedIps,
      flaggedUsers: flaggedUsers.map((u) => ({
        id: u._id.toString(),
        username: u.username,
        email: u.email,
        flagReason: u.flagReason || '',
        isBlocked: Boolean(u.isBlocked),
        blockReason: u.blockReason || '',
        lastMaskedIp: u.lastMaskedIp || 'masked',
        deviceHashShort: u.lastDeviceIdHash ? u.lastDeviceIdHash.slice(0, 10) : '—',
        createdAt: new Date(u.createdAt).toISOString(),
      })),
      flaggedParticipations: flaggedParticipations
        .filter((p) => !blockedUserIds.has(p.userId.toString()))
        .map((p) => ({
          id: p._id.toString(),
          username: p.username,
          giveawayId: p.giveawayId.toString(),
          maskedIp: p.maskedIp || 'masked',
          deviceHashShort: p.deviceIdHash.slice(0, 10),
          flagReason: p.flagReason || '',
          joinedAt: new Date(p.joinedAt).toISOString(),
        })),
      events: recentEvents.map((e) => ({
        id: e._id.toString(),
        type: e.type,
        severity: e.severity,
        maskedIp: e.maskedIp || '—',
        deviceHashShort: e.deviceIdHash ? e.deviceIdHash.slice(0, 10) : '—',
        details: e.details,
        createdAt: new Date(e.createdAt).toISOString(),
      })),
    });
  } catch (err) {
    console.error('Admin anti-cheat GET error:', err);
    return NextResponse.json({ error: 'Failed to load anti-cheat report.' }, { status: 500 });
  }
}
