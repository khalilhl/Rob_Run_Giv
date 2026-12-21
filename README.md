# RunVault — KLAR.GG Key Giveaway Platform

A modern, full-stack **Next.js + TypeScript + Tailwind CSS + Framer Motion + MongoDB Atlas** giveaway platform giving away paid **KLAR.GG keys for free**, featuring:

- **Real Participant Name Spinning Wheel (Option A)** rendered on high-DPI HTML5 Canvas with Web Audio tick sounds, neon rim lights, confetti celebration, and deterministic landing strictly matching the **server-selected CSPRNG winner**.
- **Automated 48-Hour Giveaway Ending** powered by atomic MongoDB transitions, lazy server verification, and a secured **Vercel Cron** job (`vercel.json` → `/api/cron/process-giveaways`).
- **Secure Authentication** with `bcryptjs` password hashing (cost 12), `jose` HS256 JWT stored in `HttpOnly`, `SameSite=Lax`, `Secure` cookies, CSRF Origin checks, Zod input validation, and MongoDB operator injection protection.
- **Anti-Multi-Account & Anti-Cheat System** with signed server-side device cookies, hashed device/IP storage (`Device` + `AntiCheatEvent` models), unique compound indexes (`{ userId, giveawayId }` and `{ deviceIdHash, giveawayId }`), shared IP flagging (never auto-banning legitimate households/schools), and rate limiting.
- **Protected Admin Command Center** (`/admin`) to create 48-hour giveaways, manage participants, manually end & draw winners, review suspicious accounts, view multi-account device & shared IP clusters, flag/disqualify entries, and audit CSPRNG draw proofs.
- **Discord Membership Gate** — users must join the configured Discord server before their entry is accepted. Real membership verification uses Discord OAuth2 (`identify guilds`) when `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` are set; otherwise it falls back to a manual "I joined the server" confirmation. Admins can also block/unblock accounts by device or IP cluster.

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, `canvas-confetti`, `sonner`
- **Backend:** Next.js API Routes + Edge Middleware
- **Database:** MongoDB Atlas with Mongoose ODM
- **Auth & Security:** `bcryptjs` (bcrypt), `jose` (JWT HTTP-only cookies), `zod`, HMAC-SHA256 hashed IP/device identifiers, `crypto.randomInt` CSPRNG

---

## Local Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` and fill in your values:
```bash
cp .env.example .env.local
```

Generate strong secrets:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Required variables:
- `MONGODB_URI` — Your MongoDB Atlas connection string
- `JWT_SECRET` — Random hex secret (min 16 chars, recommended 64 hex chars)
- `DEVICE_SECRET` — Separate random hex secret for device cookies & HMAC hashes
- `CRON_SECRET` — Secret Bearer token protecting `/api/cron/process-giveaways`
- `NEXT_PUBLIC_APP_URL` — `http://localhost:3000` locally or your production Vercel URL

Optional Discord gate variables:
- `NEXT_PUBLIC_DISCORD_INVITE_URL` — public invite link users must join (defaults to `https://discord.gg/qaysJzfzZ`)
- `DISCORD_CLIENT_ID` / `DISCORD_CLIENT_SECRET` — enable real OAuth2 membership verification
- `DISCORD_GUILD_ID` — required server ID (auto-detected from the invite link when omitted)
- In the Discord Developer Portal, add `<NEXT_PUBLIC_APP_URL>/api/discord/callback` as an OAuth2 redirect URI.
- Without OAuth credentials, the gate uses a manual "I joined the server" confirmation instead.

### 3. Seed Your First Admin Account & Initial 48h Giveaway
Set `ADMIN_USERNAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env.local`, then run:
```bash
npm run seed:admin
```
> **Note:** No mock users or fake participants are inserted. All users, entries, giveaways, and winners come strictly from MongoDB.

### 4. Run the Development Server
```bash
npm run dev
```
Open `http://localhost:3000`.

---

## MongoDB Collections & Indexes

| Model | Purpose | Key Indexes |
| --- | --- | --- |
| `User` | Registered accounts & roles (`user`/`admin`), Discord verification state | Unique `usernameLower`, unique `email`, `lastIpHash`, `lastDeviceIdHash`, `discordId` |
| `Giveaway` | 48-hour giveaways, winner info & CSPRNG audit proof | `{ status, endDate }`, `createdAt` |
| `Participation` | Entries linking users to giveaways | Unique `{ userId, giveawayId }`, unique partial `{ deviceIdHash, giveawayId }` (non-disqualified) |
| `Device` | Privacy-conscious hashed device-to-user associations | Unique `{ deviceIdHash, userId }` |
| `AntiCheatEvent` | Chronological audit log of anti-cheat & admin actions | `type`, `severity`, `createdAt` |
| `RateLimitBucket` | Serverless-safe rate limit counters | TTL index on `resetAt` |

---

## How Server-Side Winner Selection Works

1. The browser **never** chooses the winner.
2. When a giveaway's 48-hour `endDate` passes (checked by `/api/cron/process-giveaways` every 5 minutes **and** on server loaders/joins), or when an admin clicks **End & Draw Winner**, `finalizeGiveawayAtomic()` runs.
3. It loads all non-disqualified participants sorted deterministically, computes a SHA-256 hash of the participant list, selects `selectedIndex = crypto.randomInt(0, participants.length)`, and atomically transitions the giveaway using `findOneAndUpdate({ _id, status: 'active' }, ...)` so **only one winner can ever be selected**.
4. The homepage wheel reads the authoritative `winnerUsername` from the API and mathematically calculates the rotation angle so the top pointer lands dead-center on that exact username.

---

## Deploying to Vercel + MongoDB Atlas

1. **MongoDB Atlas:**
   - Create a free M0 cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
   - Under **Database Access**, create a database user with Read/Write permissions.
   - Under **Network Access**, allow access from Vercel (`0.0.0.0/0` or Vercel IP ranges).
   - Copy the Node.js connection string into `MONGODB_URI`.
2. **Vercel:**
   - Push this repository to GitHub and import it in [Vercel](https://vercel.com).
   - Add all environment variables from `.env.example` in **Project Settings → Environment Variables** (set `NEXT_PUBLIC_APP_URL` to your Vercel domain).
   - Deploy! `vercel.json` automatically registers the `/api/cron/process-giveaways` cron job (every 5 minutes) and Vercel injects `Authorization: Bearer <CRON_SECRET>`.
   - *Note:* Vercel Hobby plan limits cron frequency to once daily unless you upgrade to Pro or trigger `POST /api/cron/process-giveaways` with `Authorization: Bearer <CRON_SECRET>` from an external scheduler (e.g., GitHub Actions or cron-job.org). Even without cron, lazy server-side verification (`processExpiredGiveaways`) finalizes expired giveaways automatically on the very first request after `endDate`.
3. Run `npm run seed:admin` locally pointing at your production `MONGODB_URI` to create your admin account, then sign in at `/login`.

---

## Anti-Cheat Architecture

- **Device Cookie:** On first visit, Edge middleware issues a signed HTTP-only `rr_device_id` cookie (`SameSite=Lax`, `Secure` in prod). Only its HMAC-SHA256 hash is stored in MongoDB.
- **One Entry per Device per Giveaway:** Enforced in both API logic and a unique partial compound MongoDB index `{ deviceIdHash: 1, giveawayId: 1 }`.
- **Shared IP Handling:** IPs are hashed via HMAC-SHA256 (`ipHash`) and masked (`192.168.*.*`) for admin display. Shared IPs **flag** entries for human review in `/admin` rather than auto-banning legitimate households or campuses (configurable via `ANTICHEAT_STRICT_IP_BLOCK`).
- **Rate Limiting:** Applied to registration, login, and giveaway join routes using MongoDB-backed TTL buckets with an in-memory fallback.
