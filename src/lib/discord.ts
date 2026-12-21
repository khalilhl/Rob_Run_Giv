import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { connectDB } from './mongodb';
import { User } from '@/models/User';

const DISCORD_API = 'https://discord.com/api/v10';
const DEFAULT_INVITE_URL = 'https://discord.gg/qaysJzfzZ';
// Fallback guild ID for the default invite (used only if the invite lookup fails).
const DEFAULT_GUILD_ID = '1584707520943882271';
const MEMBERSHIP_TTL_MS = 24 * 60 * 60 * 1000;

let cachedGuildId: string | null = null;

function normalizeInviteUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:') return null;
    if (host !== 'discord.gg' && host !== 'www.discord.gg' && host !== 'discord.com' && host !== 'www.discord.com') {
      return null;
    }
    if (url.pathname === '/' || url.pathname === '') return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Public invite URL used by the UI and join-gate error messages. */
export function getDiscordInviteUrl(): string {
  return (
    normalizeInviteUrl(process.env.NEXT_PUBLIC_DISCORD_INVITE_URL) ||
    normalizeInviteUrl(process.env.NEXT_PUBLIC_SOCIAL_DISCORD) ||
    DEFAULT_INVITE_URL
  );
}

export interface DiscordOAuthConfig {
  clientId: string;
  clientSecret: string;
}

/** Real membership verification is enabled only when both OAuth credentials exist. */
export function getDiscordOAuthConfig(): DiscordOAuthConfig | null {
  const clientId = process.env.DISCORD_CLIENT_ID?.trim();
  const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function getRequestOrigin(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fall through to request origin.
    }
  }
  return req.nextUrl.origin;
}

/* ------------------------------------------------------------------ */
/* Token encryption (access/refresh tokens are never stored in clear)  */
/* ------------------------------------------------------------------ */

function getTokenKey(): Buffer | null {
  const secret = process.env.DISCORD_TOKEN_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 16) return null;
  return crypto.createHash('sha256').update(secret).digest();
}

function encryptToken(value: string): string | null {
  const key = getTokenKey();
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decryptToken(value?: string | null): string | null {
  if (!value) return null;
  const key = getTokenKey();
  if (!key) return null;
  const [ivPart, tagPart, dataPart] = value.split('.');
  if (!ivPart || !tagPart || !dataPart) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivPart, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Discord API helpers                                                 */
/* ------------------------------------------------------------------ */

async function discordFetch(path: string, init?: RequestInit): Promise<Response | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    return await fetch(`${DISCORD_API}${path}`, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'User-Agent': 'RunVault/1.0',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function inviteCodeFromUrl(url: string): string | null {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    return parts[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolves the guild ID either from DISCORD_GUILD_ID or from the public invite.
 * The invite lookup does not need any bot token and is cached in memory.
 */
export async function getDiscordGuildId(): Promise<string | null> {
  if (cachedGuildId) return cachedGuildId;

  const configured = process.env.DISCORD_GUILD_ID?.trim();
  if (configured) {
    cachedGuildId = configured;
    return cachedGuildId;
  }

  const code = inviteCodeFromUrl(getDiscordInviteUrl());
  if (!code) return null;

  const res = await discordFetch(`/invites/${encodeURIComponent(code)}?with_counts=true`);
  if (!res || !res.ok) {
    return code === 'qaysJzfzZ' ? DEFAULT_GUILD_ID : null;
  }

  try {
    const data = (await res.json()) as { guild?: { id?: string } };
    const id = typeof data.guild?.id === 'string' ? data.guild.id : null;
    if (id) cachedGuildId = id;
    return cachedGuildId ?? (code === 'qaysJzfzZ' ? DEFAULT_GUILD_ID : null);
  } catch {
    return code === 'qaysJzfzZ' ? DEFAULT_GUILD_ID : null;
  }
}

export function buildDiscordAuthorizeUrl(state: string, redirectUri: string): string {
  const config = getDiscordOAuthConfig();
  if (!config) throw new Error('Discord OAuth is not configured.');
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: 'code',
    scope: 'identify guilds',
    state,
    redirect_uri: redirectUri,
    prompt: 'consent',
  });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

export interface DiscordTokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

interface DiscordTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

async function requestToken(body: URLSearchParams): Promise<DiscordTokenSet | null> {
  const res = await discordFetch('/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res || !res.ok) return null;
  try {
    const data = (await res.json()) as DiscordTokenResponse;
    if (!data.access_token) return null;
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: Number(data.expires_in) || 604800,
    };
  } catch {
    return null;
  }
}

export async function exchangeDiscordCode(
  code: string,
  redirectUri: string
): Promise<DiscordTokenSet | null> {
  const config = getDiscordOAuthConfig();
  if (!config) return null;
  return requestToken(
    new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    })
  );
}

export async function refreshDiscordAccessToken(
  refreshToken: string
): Promise<DiscordTokenSet | null> {
  const config = getDiscordOAuthConfig();
  if (!config) return null;
  return requestToken(
    new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    })
  );
}

export interface DiscordProfile {
  id: string;
  username: string;
  globalName?: string | null;
}

export async function fetchDiscordProfile(
  accessToken: string
): Promise<DiscordProfile | null> {
  const res = await discordFetch('/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res || !res.ok) return null;
  try {
    const data = (await res.json()) as {
      id?: string;
      username?: string;
      global_name?: string | null;
    };
    if (!data.id || !data.username) return null;
    return { id: data.id, username: data.username, globalName: data.global_name };
  } catch {
    return null;
  }
}

export async function fetchDiscordGuildIds(accessToken: string): Promise<string[] | null> {
  const res = await discordFetch('/users/@me/guilds', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res || !res.ok) return null;
  try {
    const data = (await res.json()) as { id?: string }[];
    if (!Array.isArray(data)) return null;
    return data.map((guild) => guild.id).filter((id): id is string => typeof id === 'string');
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Gate state                                                          */
/* ------------------------------------------------------------------ */

export type DiscordGateMode = 'oauth' | 'manual';

export interface DiscordGateStatus {
  required: true;
  verified: boolean;
  oauthEnabled: boolean;
  inviteUrl: string;
  mode: DiscordGateMode;
  discordUsername?: string | null;
  verifiedAt?: string | null;
  reason?: string;
}

export interface DiscordMembershipCheck {
  verified: boolean;
  discordUsername?: string | null;
  verifiedAt?: string | null;
  reason?: string;
}

/** Stores a freshly linked Discord account and whether it is in the required guild. */
export async function linkDiscordAccount(params: {
  userId: string;
  tokens: DiscordTokenSet;
  profile: DiscordProfile;
  guildIds: string[];
}): Promise<{ verified: boolean; guildId: string | null }> {
  const guildId = await getDiscordGuildId();
  const verified = Boolean(guildId && params.guildIds.includes(guildId));

  const accessToken = encryptToken(params.tokens.accessToken);
  const refreshToken = params.tokens.refreshToken
    ? encryptToken(params.tokens.refreshToken)
    : null;

  await User.updateOne(
    { _id: params.userId },
    {
      $set: {
        discordId: params.profile.id,
        discordUsername: params.profile.globalName || params.profile.username,
        discordGuildMember: verified,
        discordMembershipVerifiedAt: new Date(),
        discordTokenExpiresAt: new Date(Date.now() + params.tokens.expiresIn * 1000),
        ...(accessToken ? { discordAccessToken: accessToken } : {}),
        ...(refreshToken ? { discordRefreshToken: refreshToken } : {}),
      },
    }
  );

  return { verified, guildId };
}

/**
 * Re-checks guild membership with the stored (encrypted) Discord tokens.
 * Refreshes the access token when needed. Never trusts the browser.
 */
export async function refreshDiscordMembership(
  userId: string
): Promise<DiscordMembershipCheck> {
  const user = await User.findById(userId)
    .select(
      'discordUsername discordAccessToken discordRefreshToken discordTokenExpiresAt'
    )
    .lean();
  if (!user) return { verified: false, reason: 'missing_user' };

  let accessToken = decryptToken(user.discordAccessToken);
  let refreshToken: string | null = decryptToken(user.discordRefreshToken);
  const expiresAt = user.discordTokenExpiresAt
    ? new Date(user.discordTokenExpiresAt).getTime()
    : 0;

  const tokenUpdate: Record<string, unknown> = {};

  if (!accessToken || (expiresAt > 0 && expiresAt < Date.now() + 60_000)) {
    if (!refreshToken) return { verified: false, reason: 'reconnect' };
    const refreshed = await refreshDiscordAccessToken(refreshToken);
    if (!refreshed) return { verified: false, reason: 'reconnect' };
    accessToken = refreshed.accessToken;
    if (refreshed.refreshToken) refreshToken = refreshed.refreshToken;

    const encryptedAccess = encryptToken(accessToken);
    const encryptedRefresh = refreshToken ? encryptToken(refreshToken) : null;
    if (encryptedAccess) tokenUpdate.discordAccessToken = encryptedAccess;
    if (encryptedRefresh) tokenUpdate.discordRefreshToken = encryptedRefresh;
    tokenUpdate.discordTokenExpiresAt = new Date(Date.now() + refreshed.expiresIn * 1000);
  }

  const [guildId, guildIds] = await Promise.all([
    getDiscordGuildId(),
    fetchDiscordGuildIds(accessToken),
  ]);

  if (!guildIds) return { verified: false, reason: 'discord_unavailable' };

  const verified = Boolean(guildId && guildIds.includes(guildId));
  const verifiedAt = new Date();

  await User.updateOne(
    { _id: userId },
    {
      $set: {
        ...tokenUpdate,
        discordGuildMember: verified,
        discordMembershipVerifiedAt: verifiedAt,
      },
    }
  );

  return {
    verified,
    discordUsername: user.discordUsername || null,
    verifiedAt: verifiedAt.toISOString(),
    reason: verified ? undefined : 'not_member',
  };
}

/**
 * Single source of truth used by the join API and the client status endpoint.
 * - OAuth configured: verified membership is re-checked at most once per 24h.
 * - OAuth missing: the manual "I joined" confirmation is required instead.
 */
export async function getDiscordGateStatus(
  userId: string,
  options?: { forceRefresh?: boolean }
): Promise<DiscordGateStatus> {
  await connectDB();

  const oauthEnabled = Boolean(getDiscordOAuthConfig());
  const inviteUrl = getDiscordInviteUrl();
  const mode: DiscordGateMode = oauthEnabled ? 'oauth' : 'manual';

  const user = await User.findById(userId)
    .select(
      'discordUsername discordGuildMember discordMembershipVerifiedAt discordJoinConfirmedAt'
    )
    .lean();

  const base = {
    required: true as const,
    oauthEnabled,
    inviteUrl,
    mode,
    discordUsername: user?.discordUsername || null,
  };

  if (!user) return { ...base, verified: false, verifiedAt: null };

  if (!oauthEnabled) {
    const confirmedAt = user.discordJoinConfirmedAt
      ? new Date(user.discordJoinConfirmedAt)
      : null;
    return {
      ...base,
      verified: Boolean(confirmedAt),
      verifiedAt: confirmedAt ? confirmedAt.toISOString() : null,
    };
  }

  const verifiedAt = user.discordMembershipVerifiedAt
    ? new Date(user.discordMembershipVerifiedAt)
    : null;

  const stillFresh = Boolean(
    user.discordGuildMember &&
      verifiedAt &&
      Date.now() - verifiedAt.getTime() < MEMBERSHIP_TTL_MS
  );

  if (stillFresh && !options?.forceRefresh) {
    return { ...base, verified: true, verifiedAt: verifiedAt!.toISOString() };
  }

  const check = await refreshDiscordMembership(userId);
  return {
    ...base,
    verified: check.verified,
    verifiedAt: check.verifiedAt ?? (verifiedAt ? verifiedAt.toISOString() : null),
    reason: check.reason,
  };
}
