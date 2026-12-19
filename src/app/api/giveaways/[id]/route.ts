import { NextResponse, type NextRequest } from 'next/server';
import { connectDB } from '@/lib/mongodb';
import { Giveaway } from '@/models/Giveaway';
import { Participation } from '@/models/Participation';
import {
  finalizeGiveawayAtomic,
  serializeGiveaway,
} from '@/lib/giveaway-service';
import { isValidObjectId } from '@/lib/utils';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { stripDangerousKeys, updateGiveawaySchema } from '@/lib/validation';
import { verifyCsrfOrigin } from '@/lib/security';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  try {
    await connectDB();
    let giveaway = await Giveaway.findById(id).lean();
    if (!giveaway) {
      return NextResponse.json({ error: 'Giveaway not found.' }, { status: 404 });
    }

    if (giveaway.status === 'active' && new Date(giveaway.endDate).getTime() <= Date.now()) {
      await finalizeGiveawayAtomic(id, 'auto-check');
      giveaway = await Giveaway.findById(id).lean();
      if (!giveaway) {
        return NextResponse.json({ error: 'Giveaway not found.' }, { status: 404 });
      }
    }

    const participants = await Participation.find({
      giveawayId: id,
      status: { $in: ['eligible', 'flagged'] },
    })
      .sort({ joinedAt: 1, _id: 1 })
      .select('_id username joinedAt status')
      .lean();

    return NextResponse.json({
      giveaway: serializeGiveaway(giveaway),
      participants: participants.map((p) => ({
        id: p._id.toString(),
        username: p.username,
        joinedAt: new Date(p.joinedAt).toISOString(),
        status: p.status,
      })),
    });
  } catch (err) {
    console.error('GET /api/giveaways/[id] error:', err);
    return NextResponse.json({ error: 'Failed to load giveaway.' }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }

  const parsed = updateGiveawaySchema.safeParse(stripDangerousKeys(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid update payload.' },
      { status: 400 }
    );
  }

  try {
    await connectDB();
    const update: Record<string, unknown> = {};
    if (parsed.data.title) update.title = parsed.data.title;
    if (parsed.data.description) update.description = parsed.data.description;
    if (parsed.data.prizeDetails) update.prizeDetails = parsed.data.prizeDetails;
    if (parsed.data.endDate) update.endDate = new Date(parsed.data.endDate);

    const updated = await Giveaway.findByIdAndUpdate(id, { $set: update }, { new: true });
    if (!updated) {
      return NextResponse.json({ error: 'Giveaway not found.' }, { status: 404 });
    }

    return NextResponse.json({
      message: 'Giveaway updated.',
      giveaway: serializeGiveaway(updated),
    });
  } catch (err) {
    console.error('PATCH /api/giveaways/[id] error:', err);
    return NextResponse.json({ error: 'Failed to update giveaway.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });

  const { id } = await context.params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  try {
    await connectDB();
    const deleted = await Giveaway.findByIdAndDelete(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Giveaway not found.' }, { status: 404 });
    }
    await Participation.deleteMany({ giveawayId: id });
    return NextResponse.json({ message: 'Giveaway deleted.' });
  } catch (err) {
    console.error('DELETE /api/giveaways/[id] error:', err);
    return NextResponse.json({ error: 'Failed to delete giveaway.' }, { status: 500 });
  }
}
