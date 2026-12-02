import { Schema, model } from 'mongoose';

const eventTypeSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    examplePayload: { type: Schema.Types.Mixed },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true },
);
eventTypeSchema.index({ projectId: 1, name: 1 }, { unique: true });

export const EventType = model('EventType', eventTypeSchema);
