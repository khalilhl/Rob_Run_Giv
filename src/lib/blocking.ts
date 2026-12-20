import mongoose from 'mongoose';
import { User } from '@/models/User';
import { Device } from '@/models/Device';
import { Participation } from '@/models/Participation';
import { BlockedIdentifier, type BlockedIdentifierKind } from '@/models/BlockedIdentifier';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { isValidObjectId } from './utils';

export interface BlockStatus {
  blocked: boolean;
  kind?: BlockedIdentifierKind;
  reason: string;
}

/**
 * Checks whether a hashed device identifier or IP hash is blacklisted.
 * Device hashes come from the signed HTTP-only cookie, so they remain the
 * same even when the visitor changes IP (VPN, proxy, mobile network...).
 */
export async function getBlockStatus(
  deviceIdHash: string,
  ipHash: string
): Promise<BlockStatus> {
  const hits = await BlockedIdentifier.find({
    $or: [
      { kind: 'device', hash: deviceIdHash },
      { kind: 'ip', hash: ipHash },
    ],
  })
    .select('kind reason')
    .lean();

  if (hits.length === 0) return { blocked: false, reason: '' };

  const hit = hits.find((h) => h.kind === 'device') ?? hits[0];
  return {
    blocked: true,
    kind: hit.kind as BlockedIdentifierKind,
    reason:
      hit.reason ||
      (hit.kind === 'device'
        ? 'This device has been blocked by an administrator.'
        : 'This network has been blocked by an administrator.'),
  };
}

/** Collects every device hash ever linked to the given user IDs. */
export async function collectDeviceHashes(userIds: string[]): Promise<string[]> {
  const ids = [...new Set(userIds.filter(isValidObjectId))].map(
    (id) => new mongoose.Types.ObjectId(id)
  );
  if (ids.length === 0) return [];

  const [deviceHashes, participationHashes, users] = await Promise.all([
    Device.distinct('deviceIdHash', { userId: { $in: ids } }),
    Participation.distinct('deviceIdHash', { userId: { $in: ids } }),
    User.find({ _id: { $in: ids } }).select('lastDeviceIdHash').lean(),
  ]);

  const hashes = new Set<string>();
  for (const hash of deviceHashes) if (hash) hashes.add(hash);
  for (const hash of participationHashes) if (hash) hashes.add(hash);
  for (const user of users) if (user.lastDeviceIdHash) hashes.add(user.lastDeviceIdHash);
  return Array.from(hashes);
}

export interface BlockAccountsOptions {
  reason?: string;
  blockedBy: string;
  adminUsername: string;
  extraDeviceHashes?: string[];
  eventType?: 'ADMIN_BLOCK' | 'ADMIN_BLOCK_CLUSTER';
}

export interface BlockAccountsResult {
  blockedUsers: number;
  blockedDevices: number;
  skippedAdmins: number;
}

/**
 * Blocks one or more accounts and blacklists every device they have used.
 * Because devices are blacklisted (not only IPs), the block keeps working
 * after the user switches to a VPN or another IP address.
 */
export async function blockAccountsByUserIds(
  userIds: string[],
  options: BlockAccountsOptions
): Promise<BlockAccountsResult> {
  const uniqueIds = [...new Set(userIds.filter(isValidObjectId))];
  if (uniqueIds.length === 0) {
    return { blockedUsers: 0, blockedDevices: 0, skippedAdmins: 0 };
  }

  const users = await User.find({ _id: { $in: uniqueIds } })
    .select('_id username role')
    .lean();
  const targets = users.filter((user) => user.role !== 'admin');
  const skippedAdmins = users.length - targets.length;
  if (targets.length === 0) {
    return { blockedUsers: 0, blockedDevices: 0, skippedAdmins };
  }

  const reason = options.reason?.trim() || 'Blocked by administrator for multi-account abuse.';
  const now = new Date();
  const targetIds = targets.map((user) => user._id);
  const blockedByObjectId = new mongoose.Types.ObjectId(options.blockedBy);

  await User.updateMany(
    { _id: { $in: targetIds } },
    {
      $set: {
        isBlocked: true,
        blockReason: reason,
        blockedAt: now,
        blockedBy: blockedByObjectId,
      },
    }
  );

  const deviceHashes = new Set(await collectDeviceHashes(targets.map((u) => u._id.toString())));
  for (const hash of options.extraDeviceHashes ?? []) {
    if (hash) deviceHashes.add(hash);
  }

  if (deviceHashes.size > 0) {
    await BlockedIdentifier.bulkWrite(
      Array.from(deviceHashes).map((hash) => ({
        updateOne: {
          filter: { kind: 'device' as const, hash },
          update: {
            $setOnInsert: {
              kind: 'device' as const,
              hash,
              reason,
              blockedBy: blockedByObjectId,
              createdAt: now,
            },
          },
          upsert: true,
        },
      }))
    );
  }

  await AntiCheatEvent.insertMany(
    targets.map((user) => ({
      type: options.eventType ?? 'ADMIN_BLOCK',
      severity: 'high' as const,
      userId: user._id,
      details: `Admin ${options.adminUsername} blocked "${user.username}": ${reason}`,
    }))
  );

  return {
    blockedUsers: targets.length,
    blockedDevices: deviceHashes.size,
    skippedAdmins,
  };
}

export interface UnblockAccountOptions {
  blockedBy: string;
  adminUsername: string;
}

/**
 * Unblocks a single account. Its device hashes are released from the
 * blacklist only if no other blocked account still uses the same device.
 */
export async function unblockAccount(
  userId: string,
  options: UnblockAccountOptions
): Promise<{ unblocked: boolean; releasedDevices: number }> {
  if (!isValidObjectId(userId)) return { unblocked: false, releasedDevices: 0 };

  const user = await User.findById(userId).select('_id username role isBlocked').lean();
  if (!user || user.role === 'admin') return { unblocked: false, releasedDevices: 0 };

  const deviceHashes = await collectDeviceHashes([userId]);

  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        isBlocked: false,
        blockReason: '',
        blockedAt: null,
        blockedBy: null,
      },
    }
  );

  const otherBlockedUsers = await User.find({ isBlocked: true, _id: { $ne: user._id } })
    .select('_id')
    .lean();
  const stillBlockedHashes = new Set(
    await collectDeviceHashes(otherBlockedUsers.map((u) => u._id.toString()))
  );
  const releasable = deviceHashes.filter((hash) => !stillBlockedHashes.has(hash));

  let releasedDevices = 0;
  if (releasable.length > 0) {
    const result = await BlockedIdentifier.deleteMany({
      kind: 'device',
      hash: { $in: releasable },
    });
    releasedDevices = result.deletedCount ?? 0;
  }

  await AntiCheatEvent.create({
    type: 'ADMIN_UNBLOCK',
    severity: 'low',
    userId: user._id,
    details: `Admin ${options.adminUsername} unblocked "${user.username}".`,
  });

  return { unblocked: true, releasedDevices };
}

/** Adds a single device/IP hash to the blacklist (used by cluster blocking). */
export async function blockIdentifier(
  kind: BlockedIdentifierKind,
  hash: string,
  options: { reason?: string; blockedBy: string }
): Promise<void> {
  if (!hash) return;
  const reason = options.reason?.trim() || 'Blocked by administrator.';
  await BlockedIdentifier.updateOne(
    { kind, hash },
    {
      $setOnInsert: {
        kind,
        hash,
        reason,
        blockedBy: new mongoose.Types.ObjectId(options.blockedBy),
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );
}

/** Logs an attempt to use a blocked device/IP. Never blocks the request itself. */
export async function recordBlockedAttempt(params: {
  deviceIdHash: string;
  ipHash: string;
  maskedIp: string;
  reason: string;
  path: string;
}): Promise<void> {
  try {
    await AntiCheatEvent.create({
      type: 'BLOCKED_IDENTIFIER_ATTEMPT',
      severity: 'medium',
      deviceIdHash: params.deviceIdHash,
      ipHash: params.ipHash,
      maskedIp: params.maskedIp,
      details: `Blocked visitor tried ${params.path}: ${params.reason}`.slice(0, 500),
    });
  } catch {
    // Logging must never break the auth flow.
  }
}
