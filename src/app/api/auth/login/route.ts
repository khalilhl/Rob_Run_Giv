import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { connectDB } from '@/lib/mongodb';
import { User } from '@/models/User';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { loginSchema, stripDangerousKeys } from '@/lib/validation';
import { setSessionCookie, signSessionToken } from '@/lib/auth';
import {
  attachDeviceCookieIfNew,
  recordDeviceForUser,
  resolveClientIdentity,
} from '@/lib/anticheat';
import { checkRateLimit } from '@/lib/rateLimit';
import { ServerConfigError, verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
    }

    const identity = await resolveClientIdentity(req);

    const rl = await checkRateLimit(`login:ip:${identity.ipHash}`, 15, 15 * 60);
    if (!rl.allowed) {
      await AntiCheatEvent.create({
        type: 'RATE_LIMIT_HIT',
        severity: 'medium',
        deviceIdHash: identity.deviceIdHash,
        ipHash: identity.ipHash,
        maskedIp: identity.maskedIp,
        details: 'Login rate limit exceeded.',
      }).catch(() => {});

      return NextResponse.json(
        { error: 'Too many login attempts. Please wait a few minutes and try again.' },
        { status: 429 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const parsed = loginSchema.safeParse(stripDangerousKeys(rawBody));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid credentials.' },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;

    await connectDB();

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json({ error: 'Invalid email or password.' }, { status: 401 });
    }

    await recordDeviceForUser(user._id, identity);

    const token = await signSessionToken({
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
    });

    const res = NextResponse.json({
      message: 'Signed in successfully!',
      user: {
        id: user._id.toString(),
        username: user.username,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      },
    });

    setSessionCookie(res, token);
    attachDeviceCookieIfNew(res, identity);
    return res;
  } catch (err) {
    if (err instanceof ServerConfigError) {
      console.error('Login configuration error:', err.message);
      return NextResponse.json(
        { error: 'Server configuration error. Please contact the site administrator.' },
        { status: 500 }
      );
    }
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Failed to sign in. Please try again.' }, { status: 500 });
  }
}
