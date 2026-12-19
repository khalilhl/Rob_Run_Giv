import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { finalizeGiveawayAtomic } from '@/lib/giveaway-service';
import { verifyCsrfOrigin } from '@/lib/security';
import { isValidObjectId } from '@/lib/utils';

export async function POST(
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
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  try {
    const result = await finalizeGiveawayAtomic(id, 'admin', admin.id);
    if (!result.giveaway) {
      return NextResponse.json({ error: 'Giveaway not found.' }, { status: 404 });
    }
    if (result.alreadyFinished) {
      return NextResponse.json(
        {
          error: 'This giveaway has already finished and selected a winner.',
          giveaway: result.giveaway,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      message: result.winnerUsername
        ? `Winner selected securely: ${result.winnerUsername}`
        : 'Giveaway ended with 0 eligible participants.',
      giveaway: result.giveaway,
      winnerUsername: result.winnerUsername,
      eligibleCount: result.eligibleCount,
    });
  } catch (err) {
    console.error('Admin draw error:', err);
    return NextResponse.json({ error: 'Failed to finalize giveaway.' }, { status: 500 });
  }
}
