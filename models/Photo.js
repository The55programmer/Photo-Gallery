import mongoose from 'mongoose';

const photoSchema = new mongoose.Schema(
  {
    albumId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Album',
      required: true,
      index: true
    },
    filename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255
    },
    thumbUrl: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1024
    },
    r2Keys: {
      thumb: { type: String, required: true, select: false },
      full: { type: String, required: true, select: false }
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { versionKey: false }
);

export const Photo = mongoose.model('Photo', photoSchema);