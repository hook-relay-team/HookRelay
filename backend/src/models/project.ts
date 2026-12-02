import { Schema, model, type InferSchemaType } from 'mongoose';

const projectSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    settings: {
      required: true,
      default: () => ({}),
      type: new Schema(
        {
          maxAttempts: { type: Number, default: 8, min: 1, max: 8 },
          retentionDays: { type: Number, default: 30, min: 1, max: 365 },
          // consecutive failures before an endpoint is auto-disabled
          autoDisableThreshold: { type: Number, default: 20, min: 1, max: 1000 },
          // ...within this window (hours); older failures do not count
          autoDisableWindowHours: { type: Number, default: 24, min: 1, max: 720 },
        },
        { _id: false },
      ),
    },
  },
  { timestamps: true },
);

export type ProjectDoc = InferSchemaType<typeof projectSchema>;
export const Project = model('Project', projectSchema);
