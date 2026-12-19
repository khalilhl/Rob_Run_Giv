import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type ChatSenderRole = 'admin' | 'winner';

export interface IWinnerMessage extends Document {
  _id: mongoose.Types.ObjectId;
  giveawayId: mongoose.Types.ObjectId;
  winnerId: mongoose.Types.ObjectId;
  senderId: mongoose.Types.ObjectId;
  senderUsername: string;
  senderRole: ChatSenderRole;
  body: string;
  readByWinner: boolean;
  readByAdmin: boolean;
  createdAt: Date;
}

const WinnerMessageSchema = new Schema<IWinnerMessage>(
  {
    giveawayId: {
      type: Schema.Types.ObjectId,
      ref: 'Giveaway',
      required: true,
      index: true,
    },
    winnerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    senderId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderUsername: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    senderRole: {
      type: String,
      enum: ['admin', 'winner'],
      required: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
    readByWinner: {
      type: Boolean,
      default: false,
      index: true,
    },
    readByAdmin: {
      type: Boolean,
      default: false,
      index: true,
    },
    createdAt: {
      type: Date,
      default: () => new Date(),
    },
  },
  {
    timestamps: false,
  }
);

WinnerMessageSchema.index({ giveawayId: 1, createdAt: 1 });

export const WinnerMessage: Model<IWinnerMessage> =
  mongoose.models.WinnerMessage ||
  mongoose.model<IWinnerMessage>('WinnerMessage', WinnerMessageSchema);
