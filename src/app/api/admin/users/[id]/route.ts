import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { blockUserSchema, stripDangerousKeys } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/security';
import { isValidObjectId } from '@/lib/utils';
import { blockAccountsByUserIds, unblockAccount } from '@/lib/blocking';
import { Device } from '@/models/Device';
import { User } from '@/models/User';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const admin = await getCurrentUserFromRequest(req);
  if (!admin) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (admin.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });
  }

  if (id === admin.id) {
    return NextResponse.json({ error: 'You cannot block your own admin account.' }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = blockUserSchema.safeParse(stripDangerousKeys(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid action.' },
      { status: 400 }
    );
  }

  try {
    await connectDB();

    const target = await User.findById(id).select('_id username role').lean();
    if (!target) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }
    if (target.role === 'admin') {
      return NextResponse.json({ error: 'Admin accounts cannot be blocked.' }, { status: 400 });
    }

    if (parsed.data.action === 'block') {
      const result = await blockAccountsByUserIds([id], {
        reason: parsed.data.reason,
        blockedBy: admin.id,
        adminUsername: admin.username,
      });
      if (result.blockedUsers === 0) {
        return NextResponse.json({ error: 'Account could not be blocked.' }, { status: 400 });
      }
      const deviceCount = await Device.countDocuments({ userId: id });
      return NextResponse.json({
        message: `Account "${target.username}" blocked${deviceCount ? ` with ${deviceCount} linked device(s)` : ''}.`,
      });
    }

    const result = await unblockAccount(id, {
      blockedBy: admin.id,
      adminUsername: admin.username,
    });
    if (!result.unblocked) {
      return NextResponse.json({ error: 'Account could not be unblocked.' }, { status: 400 });
    }
    return NextResponse.json({
      message: `Account "${target.username}" has been unblocked.`,
    });
  } catch (err) {
    console.error('Admin block user error:', err);
    return NextResponse.json({ error: 'Failed to update account block status.' }, { status: 500 });
  }
}
