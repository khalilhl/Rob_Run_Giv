import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type BlockedIdentifierKind = 'device' | 'ip';

export interface IBlockedIdentifier extends Document {
  _id: mongoose.Types.ObjectId;
  kind: BlockedIdentifierKind;
  hash: string;
  reason?: string;
  blockedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
}

const BlockedIdentifierSchema = new Schema<IBlockedIdentifier>(
  {
    kind: {
      type: String,
      enum: ['device', 'ip'],
      required: true,
      index: true,
    },
    hash: {
      type: String,
      required: true,
      index: true,
    },
    reason: {
      type: String,
      default: '',
      maxlength: 300,
    },
    blockedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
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

// One entry per hashed identifier. Device hashes are signed-cookie based, so
// they survive VPN/IP changes; IP hashes are used for network-wide blocks.
BlockedIdentifierSchema.index({ kind: 1, hash: 1 }, { unique: true });

export const BlockedIdentifier: Model<IBlockedIdentifier> =
  mongoose.models.BlockedIdentifier ||
  mongoose.model<IBlockedIdentifier>('BlockedIdentifier', BlockedIdentifierSchema);
