import crypto from 'crypto';
import mongoose from 'mongoose';
import { connectDB } from './mongodb';
import { Giveaway, type IGiveaway } from '@/models/Giveaway';
import { Participation } from '@/models/Participation';
import { sha256Hex } from './security';

export interface SerializedGiveaway {
  id: string;
  title: string;
  description: string;
  prizeDetails: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'finished';
  winnerId: string | null;
  winnerUsername: string | null;
  finishedAt: string | null;
  drawAudit: {
    algorithm: string;
    eligibleCount: number;
    selectedIndex: number;
    seedHash: string;
    participantListHash: string;
    drawnAt: string;
    triggeredBy: 'cron' | 'auto-check' | 'admin';
  } | null;
  createdAt: string;
}

export function serializeGiveaway(g: IGiveaway | Record<string, unknown>): SerializedGiveaway {
  const doc = g as IGiveaway;
  return {
    id: doc._id.toString(),
    title: doc.title,
    description: doc.description,
    prizeDetails: doc.prizeDetails || 'Verified Roblox Run account delivered securely to the winner.',
    startDate: new Date(doc.startDate).toISOString(),
    endDate: new Date(doc.endDate).toISOString(),
    status: doc.status,
    winnerId: doc.winnerId ? doc.winnerId.toString() : null,
    winnerUsername: doc.winnerUsername ?? null,
    finishedAt: doc.finishedAt ? new Date(doc.finishedAt).toISOString() : null,
    drawAudit: doc.drawAudit
      ? {
          algorithm: doc.drawAudit.algorithm,
          eligibleCount: doc.drawAudit.eligibleCount,
          selectedIndex: doc.drawAudit.selectedIndex,
          seedHash: doc.drawAudit.seedHash,
          participantListHash: doc.drawAudit.participantListHash,
          drawnAt: new Date(doc.drawAudit.drawnAt).toISOString(),
          triggeredBy: doc.drawAudit.triggeredBy,
        }
      : null,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

export interface FinalizeResult {
  giveaway: SerializedGiveaway | null;
  alreadyFinished: boolean;
  winnerUsername: string | null;
  eligibleCount: number;
}

/**
 * Atomically ends an active giveaway and selects ONE winner using Node's CSPRNG (crypto.randomInt).
 * Prevents duplicate winner selection even under concurrent requests or overlapping cron jobs.
 */
export async function finalizeGiveawayAtomic(
  giveawayId: string,
  triggeredBy: 'cron' | 'auto-check' | 'admin',
  triggeredByUserId?: string | null
): Promise<FinalizeResult> {
  await connectDB();

  const existing = await Giveaway.findById(giveawayId);
  if (!existing) {
    return {
      giveaway: null,
      alreadyFinished: false,
      winnerUsername: null,
      eligibleCount: 0,
    };
  }

  if (existing.status === 'finished') {
    return {
      giveaway: serializeGiveaway(existing),
      alreadyFinished: true,
      winnerUsername: existing.winnerUsername ?? null,
      eligibleCount: existing.drawAudit?.eligibleCount ?? 0,
    };
  }

  // Load all non-disqualified participants in deterministic order for auditable hashing
  // Flagged participants are excluded from auto-draw unless reinstated/cleared?
  // Note: Per prompt, IP sharing alone does NOT auto-ban users, so flagged entries stay
  // eligible until an admin explicitly disqualifies them after review!
  const participants = await Participation.find({
    giveawayId: new mongoose.Types.ObjectId(giveawayId),
    status: { $in: ['eligible', 'flagged'] },
  })
    .sort({ joinedAt: 1, _id: 1 })
    .select('_id userId username joinedAt')
    .lean();

  const now = new Date();

  let winnerId: mongoose.Types.ObjectId | null = null;
  let winnerUsername: string | null = null;
  let selectedIndex = -1;

  const listSnapshot = participants
    .map((p) => `${p.userId.toString()}:${p.username}`)
    .join('|');
  const participantListHash = sha256Hex(listSnapshot || 'empty');
  const entropyHex = crypto.randomBytes(32).toString('hex');

  if (participants.length > 0) {
    // Cryptographically secure uniform random integer in [0, participants.length)
    selectedIndex = crypto.randomInt(0, participants.length);
    const chosen = participants[selectedIndex];
    winnerId = chosen.userId;
    winnerUsername = chosen.username;
  }

  const seedHash = sha256Hex(
    `${giveawayId}:${participantListHash}:${selectedIndex}:${entropyHex}:${now.toISOString()}`
  );

  // Atomic precondition: only update if status is STILL 'active'
  const updated = await Giveaway.findOneAndUpdate(
    { _id: giveawayId, status: 'active' },
    {
      $set: {
        status: 'finished',
        winnerId,
        winnerUsername,
        finishedAt: now,
        drawAudit: {
          algorithm: 'crypto.randomInt (CSPRNG)',
          eligibleCount: participants.length,
          selectedIndex,
          seedHash,
          participantListHash,
          drawnAt: now,
          triggeredBy,
          triggeredByUserId: triggeredByUserId
            ? new mongoose.Types.ObjectId(triggeredByUserId)
            : null,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    // Another worker beat us to finalizing it — return the committed result
    const fresh = await Giveaway.findById(giveawayId);
    return {
      giveaway: fresh ? serializeGiveaway(fresh) : null,
      alreadyFinished: true,
      winnerUsername: fresh?.winnerUsername ?? null,
      eligibleCount: fresh?.drawAudit?.eligibleCount ?? 0,
    };
  }

  return {
    giveaway: serializeGiveaway(updated),
    alreadyFinished: false,
    winnerUsername: updated.winnerUsername ?? null,
    eligibleCount: participants.length,
  };
}

/**
 * Checks for any active giveaway whose endDate has passed and atomically finalizes it.
 * Called by both the Vercel Cron endpoint and server data loaders so giveaways always end on time.
 */
export async function processExpiredGiveaways(
  triggeredBy: 'cron' | 'auto-check' = 'auto-check'
): Promise<number> {
  await connectDB();
  const now = new Date();

  const expired = await Giveaway.find({
    status: 'active',
    endDate: { $lte: now },
  })
    .select('_id')
    .lean();

  let processedCount = 0;
  for (const g of expired) {
    const res = await finalizeGiveawayAtomic(g._id.toString(), triggeredBy);
    if (!res.alreadyFinished && res.giveaway) {
      processedCount += 1;
    }
  }
  return processedCount;
}
