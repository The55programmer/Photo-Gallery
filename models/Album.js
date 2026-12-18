import mongoose from 'mongoose';

const creditSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: 120, default: '' },
    ig: { type: String, trim: true, maxlength: 60, default: '' },
    message: { type: String, trim: true, maxlength: 500, default: '' }
  },
  { _id: false }
);

const albumSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    slug: {
      type: String,
      required: true,
      unique: true,
      index: true,
      lowercase: true,
      trim: true,
      match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
    },
    googlePhotosUrl: { type: String, required: true, trim: true, maxlength: 1024 },
    coverImageUrl: { type: String, trim: true, maxlength: 900000, default: '' },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    isHidden: { type: Boolean, default: false, index: true },
    credit: { type: creditSchema, default: () => ({}) }
  },
  { timestamps: true }
);

export const Album = mongoose.model('Album', albumSchema);