import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type AntiCheatEventType =
  | 'DUPLICATE_DEVICE_REGISTER'
  | 'DUPLICATE_DEVICE_JOIN'
  | 'SHARED_IP_REGISTER'
  | 'SHARED_IP_JOIN'
  | 'RATE_LIMIT_HIT'
  | 'ADMIN_FLAG'
  | 'ADMIN_DISQUALIFY'
  | 'ADMIN_REINSTATE'
  | 'ADMIN_BLOCK'
  | 'ADMIN_UNBLOCK'
  | 'ADMIN_BLOCK_CLUSTER'
  | 'BLOCKED_IDENTIFIER_ATTEMPT';

export interface IAntiCheatEvent extends Document {
  _id: mongoose.Types.ObjectId;
  type: AntiCheatEventType;
  severity: 'low' | 'medium' | 'high';
  userId?: mongoose.Types.ObjectId | null;
  giveawayId?: mongoose.Types.ObjectId | null;
  deviceIdHash?: string;
  ipHash?: string;
  maskedIp?: string;
  details: string;
  createdAt: Date;
}

const AntiCheatEventSchema = new Schema<IAntiCheatEvent>(
  {
    type: {
      type: String,
      required: true,
      enum: [
        'DUPLICATE_DEVICE_REGISTER',
        'DUPLICATE_DEVICE_JOIN',
        'SHARED_IP_REGISTER',
        'SHARED_IP_JOIN',
        'RATE_LIMIT_HIT',
        'ADMIN_FLAG',
        'ADMIN_DISQUALIFY',
        'ADMIN_REINSTATE',
        'ADMIN_BLOCK',
        'ADMIN_UNBLOCK',
        'ADMIN_BLOCK_CLUSTER',
        'BLOCKED_IDENTIFIER_ATTEMPT',
      ],
      index: true,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    giveawayId: {
      type: Schema.Types.ObjectId,
      ref: 'Giveaway',
      default: null,
      index: true,
    },
    deviceIdHash: {
      type: String,
      index: true,
    },
    ipHash: {
      type: String,
      index: true,
    },
    maskedIp: {
      type: String,
    },
    details: {
      type: String,
      required: true,
      maxlength: 500,
    },
    createdAt: {
      type: Date,
      default: () => new Date(),
      index: true,
    },
  },
  {
    timestamps: false,
  }
);

export const AntiCheatEvent: Model<IAntiCheatEvent> =
  mongoose.models.AntiCheatEvent ||
  mongoose.model<IAntiCheatEvent>('AntiCheatEvent', AntiCheatEventSchema);
