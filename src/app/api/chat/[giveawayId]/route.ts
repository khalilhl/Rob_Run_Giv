import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUserFromRequest } from '@/lib/auth';
import { connectDB } from '@/lib/mongodb';
import { Giveaway } from '@/models/Giveaway';
import { WinnerMessage } from '@/models/WinnerMessage';
import { stripDangerousKeys, winnerMessageSchema } from '@/lib/validation';
import { checkRateLimit } from '@/lib/rateLimit';
import { verifyCsrfOrigin } from '@/lib/security';
import { isValidObjectId } from '@/lib/utils';

export const dynamic = 'force-dynamic';

async function authorizeChatAccess(giveawayId: string, userId: string, role: 'user' | 'admin') {
  const giveaway = await Giveaway.findById(giveawayId)
    .select('_id title prizeDetails status winnerId winnerUsername finishedAt endDate')
    .lean();

  if (!giveaway) {
    return { ok: false as const, status: 404, error: 'Giveaway not found.' };
  }
  if (giveaway.status !== 'finished' || !giveaway.winnerId) {
    return {
      ok: false as const,
      status: 400,
      error: 'Winner chat is only available after a giveaway finishes with a selected winner.',
    };
  }

  const isWinner = giveaway.winnerId.toString() === userId;
  const isAdmin = role === 'admin';
  if (!isWinner && !isAdmin) {
    return {
      ok: false as const,
      status: 403,
      error: 'Only the giveaway winner and administrators can access this chat.',
    };
  }

  return { ok: true as const, giveaway, isAdmin, isWinner };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ giveawayId: string }> }
) {
  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { giveawayId } = await context.params;
  if (!isValidObjectId(giveawayId)) {
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  try {
    await connectDB();

    const authz = await authorizeChatAccess(giveawayId, user.id, user.role);
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    // Mark incoming messages from the other party as read
    let markedReadCount = 0;
    if (authz.isAdmin) {
      const res = await WinnerMessage.updateMany(
        { giveawayId, senderRole: 'winner', readByAdmin: false },
        { $set: { readByAdmin: true } }
      );
      markedReadCount = res.modifiedCount ?? 0;
    } else {
      const res = await WinnerMessage.updateMany(
        { giveawayId, senderRole: 'admin', readByWinner: false },
        { $set: { readByWinner: true } }
      );
      markedReadCount = res.modifiedCount ?? 0;
    }

    const messages = await WinnerMessage.find({ giveawayId })
      .sort({ createdAt: 1 })
      .limit(300)
      .lean();

    return NextResponse.json({
      giveaway: {
        id: authz.giveaway._id.toString(),
        title: authz.giveaway.title,
        prizeDetails: authz.giveaway.prizeDetails || '',
        winnerUsername: authz.giveaway.winnerUsername || 'Winner',
        finishedAt: new Date(
          authz.giveaway.finishedAt || authz.giveaway.endDate
        ).toISOString(),
      },
      viewerRole: authz.isAdmin ? 'admin' : 'winner',
      markedReadCount,
      messages: messages.map((m) => ({
        id: m._id.toString(),
        senderId: m.senderId.toString(),
        senderUsername: m.senderUsername,
        senderRole: m.senderRole,
        body: m.body,
        readByWinner: m.readByWinner,
        readByAdmin: m.readByAdmin,
        createdAt: new Date(m.createdAt).toISOString(),
      })),
    });
  } catch (err) {
    console.error('GET /api/chat/[giveawayId] error:', err);
    return NextResponse.json({ error: 'Failed to load chat messages.' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ giveawayId: string }> }
) {
  if (!verifyCsrfOrigin(req)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const user = await getCurrentUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { giveawayId } = await context.params;
  if (!isValidObjectId(giveawayId)) {
    return NextResponse.json({ error: 'Invalid giveaway ID.' }, { status: 400 });
  }

  const rl = await checkRateLimit(`chat:${user.id}`, 25, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'You are sending messages too quickly. Please wait a moment.' },
      { status: 429 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = winnerMessageSchema.safeParse(stripDangerousKeys(rawBody));
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid message.' },
      { status: 400 }
    );
  }

  try {
    await connectDB();

    const authz = await authorizeChatAccess(giveawayId, user.id, user.role);
    if (!authz.ok) {
      return NextResponse.json({ error: authz.error }, { status: authz.status });
    }

    const senderRole = authz.isAdmin ? 'admin' : 'winner';

    const created = await WinnerMessage.create({
      giveawayId: authz.giveaway._id,
      winnerId: authz.giveaway.winnerId,
      senderId: user.id,
      senderUsername: user.username,
      senderRole,
      body: parsed.data.body,
      readByAdmin: senderRole === 'admin',
      readByWinner: senderRole === 'winner',
      createdAt: new Date(),
    });

    return NextResponse.json(
      {
        message: {
          id: created._id.toString(),
          senderId: created.senderId.toString(),
          senderUsername: created.senderUsername,
          senderRole: created.senderRole,
          body: created.body,
          readByWinner: created.readByWinner,
          readByAdmin: created.readByAdmin,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/chat/[giveawayId] error:', err);
    return NextResponse.json({ error: 'Failed to send message.' }, { status: 500 });
  }
}
