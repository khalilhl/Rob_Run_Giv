import type { NextRequest, NextResponse } from 'next/server';
import {
  DEVICE_COOKIE_NAME,
  setDeviceCookie,
  signDeviceToken,
  verifyDeviceToken,
} from './auth';
import { extractClientIp, generateOpaqueId, hmacHash, maskIp } from './security';
import { Device } from '@/models/Device';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { Participation } from '@/models/Participation';
import { User } from '@/models/User';
import type mongoose from 'mongoose';

export interface ClientIdentity {
  rawDeviceId: string;
  deviceIdHash: string;
  ipHash: string;
  maskedIp: string;
  userAgentHash: string;
  isNewDeviceCookie: boolean;
  signedDeviceToken?: string;
}

/**
 * Extracts and verifies the server-signed HTTP-only device cookie.
 * If missing or tampered with, mints a fresh opaque device identifier.
 */
export async function resolveClientIdentity(req: NextRequest): Promise<ClientIdentity> {
  const existingCookie = req.cookies.get(DEVICE_COOKIE_NAME)?.value;
  let rawDeviceId = existingCookie ? await verifyDeviceToken(existingCookie) : null;
  let isNewDeviceCookie = false;
  let signedDeviceToken: string | undefined;

  if (!rawDeviceId) {
    rawDeviceId = generateOpaqueId(24);
    isNewDeviceCookie = true;
    signedDeviceToken = await signDeviceToken(rawDeviceId);
  }

  const rawIp = extractClientIp(req);
  const ua = req.headers.get('user-agent') || 'unknown';

  return {
    rawDeviceId,
    deviceIdHash: hmacHash(rawDeviceId, 'device'),
    ipHash: hmacHash(rawIp, 'ip'),
    maskedIp: maskIp(rawIp),
    userAgentHash: hmacHash(ua, 'ua'),
    isNewDeviceCookie,
    signedDeviceToken,
  };
}

export function attachDeviceCookieIfNew(res: NextResponse, identity: ClientIdentity): void {
  if (identity.isNewDeviceCookie && identity.signedDeviceToken) {
    setDeviceCookie(res, identity.signedDeviceToken);
  }
}

export async function recordDeviceForUser(
  userId: mongoose.Types.ObjectId | string,
  identity: ClientIdentity
): Promise<void> {
  const now = new Date();
  await Device.findOneAndUpdate(
    { deviceIdHash: identity.deviceIdHash, userId },
    {
      $set: {
        ipHash: identity.ipHash,
        maskedIp: identity.maskedIp,
        userAgentHash: identity.userAgentHash,
        lastSeen: now,
      },
      $setOnInsert: {
        firstSeen: now,
      },
    },
    { upsert: true, new: true }
  );

  await User.findByIdAndUpdate(userId, {
    $set: {
      lastIpHash: identity.ipHash,
      lastMaskedIp: identity.maskedIp,
      lastDeviceIdHash: identity.deviceIdHash,
    },
  });
}

export async function evaluateRegistrationAntiCheat(
  userId: mongoose.Types.ObjectId,
  username: string,
  identity: ClientIdentity
): Promise<{ flagged: boolean; reason: string }> {
  const reasons: string[] = [];
  let maxSeverity: 'low' | 'medium' | 'high' = 'low';

  // 1. Check if this device has already registered other accounts
  const otherDeviceUsers = await Device.distinct('userId', {
    deviceIdHash: identity.deviceIdHash,
    userId: { $ne: userId },
  });

  if (otherDeviceUsers.length > 0) {
    reasons.push(`Device linked to ${otherDeviceUsers.length} other account(s).`);
    maxSeverity = 'high';
    await AntiCheatEvent.create({
      type: 'DUPLICATE_DEVICE_REGISTER',
      severity: 'high',
      userId,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      details: `User "${username}" registered from a device already associated with ${otherDeviceUsers.length} other account(s).`,
    });
  }

  // 2. Check shared IP registrations within the last 24 hours (informational/flag only, never auto-ban)
  const maxRegPerIp = Number(process.env.ANTICHEAT_MAX_REG_PER_IP_24H || 3);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentIpUsers = await User.countDocuments({
    lastIpHash: identity.ipHash,
    createdAt: { $gte: since },
    _id: { $ne: userId },
  });

  if (recentIpUsers >= maxRegPerIp) {
    reasons.push(`Shared IP registered ${recentIpUsers + 1} accounts in 24h.`);
    if (maxSeverity === 'low') maxSeverity = 'medium';
    await AntiCheatEvent.create({
      type: 'SHARED_IP_REGISTER',
      severity: 'medium',
      userId,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      details: `User "${username}" registered from shared IP (${identity.maskedIp}) with ${recentIpUsers} other recent account(s).`,
    });
  }

  if (reasons.length > 0) {
    const combined = reasons.join(' ');
    await User.findByIdAndUpdate(userId, {
      $set: { isFlagged: true, flagReason: combined },
    });
    return { flagged: true, reason: combined };
  }

  return { flagged: false, reason: '' };
}

export interface JoinAntiCheatResult {
  blocked: boolean;
  errorMessage?: string;
  status: 'eligible' | 'flagged';
  flagReason: string;
}

export async function evaluateJoinAntiCheat(
  userId: string,
  username: string,
  giveawayId: string,
  identity: ClientIdentity
): Promise<JoinAntiCheatResult> {
  // 1. Strict device uniqueness check for this giveaway (prevents multi-account entry from same device)
  const existingDeviceEntry = await Participation.findOne({
    giveawayId,
    deviceIdHash: identity.deviceIdHash,
    status: { $in: ['eligible', 'flagged'] },
    userId: { $ne: userId },
  }).lean();

  if (existingDeviceEntry) {
    await AntiCheatEvent.create({
      type: 'DUPLICATE_DEVICE_JOIN',
      severity: 'high',
      userId,
      giveawayId,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      details: `Blocked "${username}" from joining giveaway: same device already used by "${existingDeviceEntry.username}".`,
    });
    return {
      blocked: true,
      errorMessage:
        'A participant has already joined this giveaway from this device. Only one entry per device is allowed.',
      status: 'flagged',
      flagReason: 'Duplicate device entry blocked',
    };
  }

  // 2. Shared IP check (flag only by default, since legitimate households/schools share IPs)
  const maxIpBeforeFlag = Number(process.env.ANTICHEAT_MAX_IP_ACCOUNTS_BEFORE_FLAG || 2);
  const strictIpBlock = process.env.ANTICHEAT_STRICT_IP_BLOCK === 'true';
  const maxIpHardLimit = Number(process.env.ANTICHEAT_MAX_IP_HARD_LIMIT || 5);

  const sameIpCount = await Participation.countDocuments({
    giveawayId,
    ipHash: identity.ipHash,
    status: { $in: ['eligible', 'flagged'] },
    userId: { $ne: userId },
  });

  if (strictIpBlock && sameIpCount >= maxIpHardLimit) {
    await AntiCheatEvent.create({
      type: 'SHARED_IP_JOIN',
      severity: 'high',
      userId,
      giveawayId,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      details: `Strict IP limit reached (${sameIpCount + 1} accounts) on ${identity.maskedIp} for "${username}".`,
    });
    return {
      blocked: true,
      errorMessage:
        'Maximum number of entries from this network has been reached. Contact an admin if you believe this is an error.',
      status: 'flagged',
      flagReason: 'Strict IP limit reached',
    };
  }

  const reasons: string[] = [];

  if (sameIpCount >= maxIpBeforeFlag) {
    reasons.push(`Shared IP with ${sameIpCount} other entry/entries (${identity.maskedIp}).`);
    await AntiCheatEvent.create({
      type: 'SHARED_IP_JOIN',
      severity: 'medium',
      userId,
      giveawayId,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      details: `"${username}" joined from shared IP (${identity.maskedIp}) already used by ${sameIpCount} other participant(s). Flagged for admin review (not auto-banned).`,
    });
  }

  // 3. Also flag if this user's device is linked to multiple accounts historically
  const linkedDeviceAccounts = await Device.distinct('userId', {
    deviceIdHash: identity.deviceIdHash,
    userId: { $ne: userId },
  });
  if (linkedDeviceAccounts.length > 0) {
    reasons.push(`Device linked to ${linkedDeviceAccounts.length} other registered account(s).`);
    await AntiCheatEvent.create({
      type: 'DUPLICATE_DEVICE_JOIN',
      severity: 'high',
      userId,
      giveawayId,
      deviceIdHash: identity.deviceIdHash,
      ipHash: identity.ipHash,
      maskedIp: identity.maskedIp,
      details: `"${username}" joined with a device previously associated with ${linkedDeviceAccounts.length} other account(s).`,
    });
  }

  if (reasons.length > 0) {
    return {
      blocked: false,
      status: 'flagged',
      flagReason: reasons.join(' '),
    };
  }

  return {
    blocked: false,
    status: 'eligible',
    flagReason: '',
  };
}
