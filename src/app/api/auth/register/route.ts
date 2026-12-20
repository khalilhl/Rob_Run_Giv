import { NextResponse, type NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';
import { connectDB } from '@/lib/mongodb';
import { User } from '@/models/User';
import { AntiCheatEvent } from '@/models/AntiCheatEvent';
import { registerSchema, stripDangerousKeys } from '@/lib/validation';
import { setSessionCookie, signSessionToken } from '@/lib/auth';
import {
  attachDeviceCookieIfNew,
  evaluateRegistrationAntiCheat,
  recordDeviceForUser,
  resolveClientIdentity,
} from '@/lib/anticheat';
import { checkRateLimit } from '@/lib/rateLimit';
import { getBlockStatus, recordBlockedAttempt } from '@/lib/blocking';
import { ServerConfigError, verifyCsrfOrigin } from '@/lib/security';

export async function POST(req: NextRequest) {
  try {
    if (!verifyCsrfOrigin(req)) {
      return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
    }

    const identity = await resolveClientIdentity(req);

    // Rate limit registrations per IP and per device (8 attempts / 15 min)
    const ipRl = await checkRateLimit(`reg:ip:${identity.ipHash}`, 8, 15 * 60);
    const devRl = await checkRateLimit(`reg:dev:${identity.deviceIdHash}`, 5, 15 * 60);
    if (!ipRl.allowed || !devRl.allowed) {
      await AntiCheatEvent.create({
        type: 'RATE_LIMIT_HIT',
        severity: 'medium',
        deviceIdHash: identity.deviceIdHash,
        ipHash: identity.ipHash,
        maskedIp: identity.maskedIp,
        details: 'Registration rate limit exceeded.',
      }).catch(() => {});

      return NextResponse.json(
        { error: 'Too many registration attempts. Please try again later.' },
        { status: 429 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const parsed = registerSchema.safeParse(stripDangerousKeys(rawBody));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid registration data.' },
        { status: 400 }
      );
    }

    const { username, email, password } = parsed.data;
    const usernameLower = username.toLowerCase();

    await connectDB();

    const blockStatus = await getBlockStatus(identity.deviceIdHash, identity.ipHash);
    if (blockStatus.blocked) {
      await recordBlockedAttempt({
        deviceIdHash: identity.deviceIdHash,
        ipHash: identity.ipHash,
        maskedIp: identity.maskedIp,
        reason: blockStatus.reason,
        path: 'register',
      });
      const blockedRes = NextResponse.json(
        { error: blockStatus.reason || 'This device or network has been blocked.' },
        { status: 403 }
      );
      attachDeviceCookieIfNew(blockedRes, identity);
      return blockedRes;
    }

    const [existingEmail, existingUsername] = await Promise.all([
      User.findOne({ email }).select('_id').lean(),
      User.findOne({ usernameLower }).select('_id').lean(),
    ]);

    if (existingEmail) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 }
      );
    }

    if (existingUsername) {
      return NextResponse.json(
        { error: 'That username is already taken. Please choose another.' },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await User.create({
      username,
      usernameLower,
      email,
      passwordHash,
      role: 'user',
      lastIpHash: identity.ipHash,
      lastMaskedIp: identity.maskedIp,
      lastDeviceIdHash: identity.deviceIdHash,
    });

    await recordDeviceForUser(user._id, identity);
    await evaluateRegistrationAntiCheat(user._id, user.username, identity);

    const token = await signSessionToken({
      userId: user._id.toString(),
      username: user.username,
      role: user.role,
    });

    const res = NextResponse.json(
      {
        message: 'Account created successfully!',
        user: {
          id: user._id.toString(),
          username: user.username,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt,
        },
      },
      { status: 201 }
    );

    setSessionCookie(res, token);
    attachDeviceCookieIfNew(res, identity);
    return res;
  } catch (err: unknown) {
    if (err instanceof ServerConfigError) {
      console.error('Register configuration error:', err.message);
      return NextResponse.json(
        { error: 'Server configuration error. Please contact the site administrator.' },
        { status: 500 }
      );
    }
    const mongoErr = err as { code?: number };
    if (mongoErr?.code === 11000) {
      return NextResponse.json(
        { error: 'Username or email is already registered.' },
        { status: 409 }
      );
    }
    console.error('Register error:', err);
    return NextResponse.json(
      { error: 'Failed to create account. Please try again.' },
      { status: 500 }
    );
  }
}
