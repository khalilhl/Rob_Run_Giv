import { NextResponse, type NextRequest } from 'next/server';
import { processExpiredGiveaways } from '@/lib/giveaway-service';
import { timingSafeEqualStr } from '@/lib/security';

export const dynamic = 'force-dynamic';

async function handleCron(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get('authorization') || '';
    const expected = `Bearer ${cronSecret}`;
    if (!timingSafeEqualStr(authHeader, expected)) {
      return NextResponse.json({ error: 'Unauthorized cron call.' }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === 'production') {
    return NextResponse.json(
      { error: 'CRON_SECRET is not configured in production.' },
      { status: 500 }
    );
  }

  try {
    const processed = await processExpiredGiveaways('cron');
    return NextResponse.json({
      ok: true,
      processed,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Cron process giveaways error:', err);
    return NextResponse.json({ error: 'Cron processing failed.' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  return handleCron(req);
}

export async function POST(req: NextRequest) {
  return handleCron(req);
}
