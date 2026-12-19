import { connectDB } from './mongodb';
import { RateLimitBucket } from '@/models/RateLimitBucket';

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

/**
 * MongoDB-backed fixed-window rate limiter suitable for Vercel serverless deployments.
 * Falls back gracefully to an in-memory map if the database is temporarily unavailable.
 */
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

export async function checkRateLimit(
  key: string,
  limit: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const now = new Date();
  const resetAt = new Date(now.getTime() + windowSeconds * 1000);

  try {
    await connectDB();

    const existing = await RateLimitBucket.findOne({ key }).lean();
    if (!existing || existing.resetAt.getTime() <= now.getTime()) {
      await RateLimitBucket.findOneAndUpdate(
        { key },
        { $set: { count: 1, resetAt } },
        { upsert: true, new: true }
      );
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
    }

    const updated = await RateLimitBucket.findOneAndUpdate(
      { key },
      { $inc: { count: 1 } },
      { new: true }
    ).lean();

    const count = updated?.count ?? existing.count + 1;
    const bucketReset = updated?.resetAt ?? existing.resetAt;
    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      resetAt: bucketReset,
    };
  } catch {
    // In-memory fallback so rate limiting keeps working without crashing the route
    const nowMs = Date.now();
    const bucket = memoryBuckets.get(key);
    if (!bucket || bucket.resetAt <= nowMs) {
      memoryBuckets.set(key, { count: 1, resetAt: resetAt.getTime() });
      return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
    }
    bucket.count += 1;
    return {
      allowed: bucket.count <= limit,
      remaining: Math.max(0, limit - bucket.count),
      resetAt: new Date(bucket.resetAt),
    };
  }
}
