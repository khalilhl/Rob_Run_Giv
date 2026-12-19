import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type GiveawayStatus = 'active' | 'finished';

export interface IDrawAudit {
  algorithm: string;
  eligibleCount: number;
  selectedIndex: number;
  seedHash: string;
  participantListHash: string;
  drawnAt: Date;
  triggeredBy: 'cron' | 'auto-check' | 'admin';
  triggeredByUserId?: mongoose.Types.ObjectId | null;
}

export interface IGiveaway extends Document {
  _id: mongoose.Types.ObjectId;
  title: string;
  description: string;
  prizeDetails: string;
  startDate: Date;
  endDate: Date;
  status: GiveawayStatus;
  winnerId?: mongoose.Types.ObjectId | null;
  winnerUsername?: string | null;
  finishedAt?: Date | null;
  drawAudit?: IDrawAudit | null;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const DrawAuditSchema = new Schema<IDrawAudit>(
  {
    algorithm: { type: String, required: true },
    eligibleCount: { type: Number, required: true },
    selectedIndex: { type: Number, required: true },
    seedHash: { type: String, required: true },
    participantListHash: { type: String, required: true },
    drawnAt: { type: Date, required: true },
    triggeredBy: {
      type: String,
      enum: ['cron', 'auto-check', 'admin'],
      required: true,
    },
    triggeredByUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { _id: false }
);

const GiveawaySchema = new Schema<IGiveaway>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 600,
    },
    prizeDetails: {
      type: String,
      trim: true,
      maxlength: 300,
      default: 'Verified Roblox Run account delivered securely to the winner.',
    },
    startDate: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    endDate: {
      type: Date,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'finished'],
      default: 'active',
      index: true,
    },
    winnerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    winnerUsername: {
      type: String,
      default: null,
    },
    finishedAt: {
      type: Date,
      default: null,
    },
    drawAudit: {
      type: DrawAuditSchema,
      default: null,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

GiveawaySchema.index({ status: 1, endDate: 1 });
GiveawaySchema.index({ createdAt: -1 });

export const Giveaway: Model<IGiveaway> =
  mongoose.models.Giveaway || mongoose.model<IGiveaway>('Giveaway', GiveawaySchema);
