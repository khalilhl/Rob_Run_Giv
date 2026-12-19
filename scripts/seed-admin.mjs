import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// Load .env.local or .env if present (without external dotenv dependency)
for (const filename of ['.env.local', '.env']) {
  const envPath = path.resolve(process.cwd(), filename);
  if (!fs.existsSync(envPath)) continue;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('Error: MONGODB_URI is not set. Add it to .env.local first.');
  process.exit(1);
}

const adminUsername = process.env.ADMIN_USERNAME || 'AdminOwner';
const adminEmail = (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || 'ChangeMe123!Strong';

const UserSchema = new mongoose.Schema(
  {
    username: { type: String, required: true, trim: true },
    usernameLower: { type: String, required: true, unique: true, lowercase: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    isFlagged: { type: Boolean, default: false },
    flagReason: { type: String, default: '' },
  },
  { timestamps: true }
);

const GiveawaySchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    prizeDetails: { type: String, default: '' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ['active', 'finished'], default: 'active' },
    winnerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    winnerUsername: { type: String, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

const User = mongoose.models.User || mongoose.model('User', UserSchema);
const Giveaway = mongoose.models.Giveaway || mongoose.model('Giveaway', GiveawaySchema);

async function run() {
  await mongoose.connect(uri);
  console.log('Connected to MongoDB Atlas.');

  let admin = await User.findOne({ email: adminEmail });
  if (!admin) {
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    admin = await User.create({
      username: adminUsername,
      usernameLower: adminUsername.toLowerCase(),
      email: adminEmail,
      passwordHash,
      role: 'admin',
    });
    console.log(`Created admin user: ${admin.username} (${admin.email})`);
  } else {
    if (admin.role !== 'admin') {
      admin.role = 'admin';
      await admin.save();
    }
    console.log(`Admin user already exists: ${admin.username} (${admin.email})`);
  }

  const activeCount = await Giveaway.countDocuments({ status: 'active' });
  if (activeCount === 0) {
    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + 48 * 60 * 60 * 1000);
    const created = await Giveaway.create({
      title: 'Roblox Run Account Giveaway #1',
      description:
        'Register a free account and click JOIN GIVEAWAY to place your username on the live spinning wheel. Winner is chosen automatically after 48 hours using a cryptographically secure server-side draw.',
      prizeDetails: 'Verified Roblox Run Account — full secure handoff to winner',
      startDate,
      endDate,
      status: 'active',
      createdBy: admin._id,
    });
    console.log(`Created initial 48h active giveaway: "${created.title}" (ends ${endDate.toISOString()})`);
  } else {
    console.log(`Skipping initial giveaway creation (${activeCount} active giveaway already exists).`);
  }

  await mongoose.disconnect();
  console.log('Done.');
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
