import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type ParticipationStatus = 'eligible' | 'flagged' | 'disqualified';

export interface IParticipation extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  giveawayId: mongoose.Types.ObjectId;
  username: string;
  deviceIdHash: string;
  ipHash: string;
  maskedIp?: string;
  status: ParticipationStatus;
  flagReason?: string;
  disqualifiedBy?: mongoose.Types.ObjectId | null;
  disqualifiedAt?: Date | null;
  joinedAt: Date;
}

const ParticipationSchema = new Schema<IParticipation>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    giveawayId: {
      type: Schema.Types.ObjectId,
      ref: 'Giveaway',
      required: true,
      index: true,
    },
    username: {
      type: String,
      required: true,
      trim: true,
    },
    deviceIdHash: {
      type: String,
      required: true,
      index: true,
    },
    ipHash: {
      type: String,
      required: true,
      index: true,
    },
    maskedIp: {
      type: String,
      default: 'masked',
    },
    status: {
      type: String,
      enum: ['eligible', 'flagged', 'disqualified'],
      default: 'eligible',
      index: true,
    },
    flagReason: {
      type: String,
      default: '',
      maxlength: 300,
    },
    disqualifiedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    disqualifiedAt: {
      type: Date,
      default: null,
    },
    joinedAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: false,
  }
);

// Prevent duplicate participation per user per giveaway
ParticipationSchema.index({ userId: 1, giveawayId: 1 }, { unique: true });

// Prevent multiple accounts from the same device entering the same giveaway
// (only applies to non-disqualified records; disqualified entries free the lock only if admin decides)
ParticipationSchema.index(
  { deviceIdHash: 1, giveawayId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['eligible', 'flagged'] } },
  }
);

ParticipationSchema.index({ giveawayId: 1, ipHash: 1 });
ParticipationSchema.index({ giveawayId: 1, joinedAt: 1 });

export const Participation: Model<IParticipation> =
  mongoose.models.Participation ||
  mongoose.model<IParticipation>('Participation', ParticipationSchema);
