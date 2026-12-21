import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type UserRole = 'user' | 'admin';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  username: string;
  usernameLower: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isFlagged: boolean;
  flagReason?: string;
  isBlocked: boolean;
  blockReason?: string;
  blockedAt?: Date | null;
  blockedBy?: mongoose.Types.ObjectId | null;
  lastIpHash?: string;
  lastMaskedIp?: string;
  lastDeviceIdHash?: string;
  discordId?: string;
  discordUsername?: string;
  discordGuildMember: boolean;
  discordMembershipVerifiedAt?: Date | null;
  discordJoinConfirmedAt?: Date | null;
  discordAccessToken?: string;
  discordRefreshToken?: string;
  discordTokenExpiresAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 20,
    },
    usernameLower: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
      index: true,
    },
    isFlagged: {
      type: Boolean,
      default: false,
      index: true,
    },
    flagReason: {
      type: String,
      default: '',
      maxlength: 300,
    },
    isBlocked: {
      type: Boolean,
      default: false,
      index: true,
    },
    blockReason: {
      type: String,
      default: '',
      maxlength: 300,
    },
    blockedAt: {
      type: Date,
      default: null,
    },
    blockedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    lastIpHash: {
      type: String,
      index: true,
    },
    lastMaskedIp: {
      type: String,
    },
    lastDeviceIdHash: {
      type: String,
      index: true,
    },
    discordId: {
      type: String,
      index: true,
      default: null,
    },
    discordUsername: {
      type: String,
      default: '',
    },
    discordGuildMember: {
      type: Boolean,
      default: false,
      index: true,
    },
    discordMembershipVerifiedAt: {
      type: Date,
      default: null,
    },
    // Used only when Discord OAuth is not configured (manual "I joined" confirmation).
    discordJoinConfirmedAt: {
      type: Date,
      default: null,
    },
    discordAccessToken: {
      type: String,
      select: false,
    },
    discordRefreshToken: {
      type: String,
      select: false,
    },
    discordTokenExpiresAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
