import { z } from 'zod';

export const usernameRegex = /^[a-zA-Z0-9_]{3,20}$/;

export const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(20, 'Username must be at most 20 characters.')
    .regex(usernameRegex, 'Username can only contain letters, numbers, and underscores.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.')
    .max(120, 'Email address is too long.'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(72, 'Password must be at most 72 characters.')
    .regex(/[A-Za-z]/, 'Password must contain at least one letter.')
    .regex(/[0-9]/, 'Password must contain at least one number.'),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.')
    .max(120),
  password: z.string().min(1, 'Password is required.').max(72),
});

export const createGiveawaySchema = z.object({
  title: z
    .string()
    .trim()
    .min(4, 'Title must be at least 4 characters.')
    .max(100, 'Title must be at most 100 characters.'),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters.')
    .max(600, 'Description must be at most 600 characters.'),
  prizeDetails: z
    .string()
    .trim()
    .max(300, 'Prize details must be at most 300 characters.')
    .optional()
    .default('Paid KLAR.GG key delivered free to the winner.'),
  durationHours: z
    .number()
    .finite()
    .min(0.1, 'Duration must be at least 0.1 hours.')
    .max(720, 'Duration cannot exceed 720 hours (30 days).')
    .default(48),
});

export const updateGiveawaySchema = z.object({
  title: z.string().trim().min(4).max(100).optional(),
  description: z.string().trim().min(10).max(600).optional(),
  prizeDetails: z.string().trim().max(300).optional(),
  endDate: z.string().datetime().optional(),
});

export const participantActionSchema = z.object({
  action: z.enum(['flag', 'unflag', 'disqualify', 'reinstate']),
  reason: z.string().trim().max(300).optional().default(''),
});

const objectIdSchema = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID.');

export const blockUserSchema = z.object({
  action: z.enum(['block', 'unblock']),
  reason: z.string().trim().max(300).optional().default(''),
});

export const blockClusterSchema = z.object({
  type: z.enum(['device', 'ip']),
  userIds: z.array(objectIdSchema).min(1).max(100),
  deviceIdHash: z.string().trim().min(32).max(128).optional(),
  ipHash: z.string().trim().min(32).max(128).optional(),
  reason: z.string().trim().max(300).optional().default(''),
});

export const winnerMessageSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(1000, 'Message cannot exceed 1000 characters.'),
});

export function stripDangerousKeys(input: unknown): unknown {
  if (Array.isArray(input)) {
    return input.map(stripDangerousKeys);
  }
  if (input && typeof input === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      if (key.startsWith('$') || key.includes('.')) continue;
      clean[key] = stripDangerousKeys(value);
    }
    return clean;
  }
  return input;
}
