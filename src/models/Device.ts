import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IDevice extends Document {
  _id: mongoose.Types.ObjectId;
  deviceIdHash: string;
  userId: mongoose.Types.ObjectId;
  ipHash: string;
  maskedIp?: string;
  userAgentHash?: string;
  firstSeen: Date;
  lastSeen: Date;
}

const DeviceSchema = new Schema<IDevice>(
  {
    deviceIdHash: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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
    userAgentHash: {
      type: String,
    },
    firstSeen: {
      type: Date,
      default: () => new Date(),
    },
    lastSeen: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: false,
  }
);

DeviceSchema.index({ deviceIdHash: 1, userId: 1 }, { unique: true });

export const Device: Model<IDevice> =
  mongoose.models.Device || mongoose.model<IDevice>('Device', DeviceSchema);
