import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { blockClusterSchema, stripDangerousKeys } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/security';
import { blockAccountsByUserIds, blockIdentifier } from '@/lib/blocking';

export async function POST(req: NextRequest) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const admin = await getCurrentUserFromRequest(req);
  if (!admin) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = blockClusterSchema.safeParse(stripDangerousKeys(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid block request.' },
      { status: 400 }
    );
  }

  const { type, userIds, deviceIdHash, ipHash, reason } = parsed.data;
  if (type === 'device' && !deviceIdHash) {
    return NextResponse.json(
      { error: 'A device hash is required to block a device cluster.' },
      { status: 400 }
    );
  }
  if (type === 'ip' && !ipHash) {
    return NextResponse.json(
      { error: 'An IP hash is required to block an IP cluster.' },
      { status: 400 }
    );
  }

  try {
    await connectDB();

    const blockReason =
      reason ||
      (type === 'device'
        ? 'Multiple accounts detected on the same device.'
        : 'Multiple accounts detected on the same IP address.');

    const result = await blockAccountsByUserIds(userIds, {
      reason: blockReason,
      blockedBy: admin.id,
      adminUsername: admin.username,
      extraDeviceHashes: type === 'device' && deviceIdHash ? [deviceIdHash] : undefined,
      eventType: 'ADMIN_BLOCK_CLUSTER',
    });

    if (result.blockedUsers === 0) {
      return NextResponse.json(
        {
          error:
            result.skippedAdmins > 0
              ? 'Only admin accounts were found in this cluster; admins cannot be blocked.'
              : 'No accounts were blocked.',
        },
        { status: 400 }
      );
    }

    // Network-level block: also reject any request from this IP hash until removed manually.
    if (type === 'ip' && ipHash) {
      await blockIdentifier('ip', ipHash, { reason: blockReason, blockedBy: admin.id });
    }

    return NextResponse.json({
      message: `Blocked ${result.blockedUsers} account(s) and ${result.blockedDevices} device(s).`,
      ...result,
    });
  } catch (err) {
    console.error('Admin block cluster error:', err);
    return NextResponse.json({ error: 'Failed to block cluster accounts.' }, { status: 500 });
  }
}
