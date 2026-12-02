import { Schema, model, type InferSchemaType } from 'mongoose';

const endpointSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true, index: true },
    url: { type: String, required: true },
    description: { type: String, default: '' },
    // empty array means "all event types"
    eventTypes: { type: [String], default: [] },
    enabled: { type: Boolean, default: true },
    // both stored AES-256-GCM encrypted
    secret: { type: String, required: true },
    previousSecret: String,
    previousSecretExpiresAt: Date,
    headers: { type: [{ _id: false, key: String, value: String }], default: [] },
    timeoutMs: { type: Number, default: 15_000, min: 1000, max: 60_000 },
    rateLimitPerSec: { type: Number, default: 10, min: 1, max: 1000 },
    consecutiveFailures: { type: Number, default: 0 },
    firstFailureAt: Date,
    disabledReason: String,
    disabledAt: Date,
  },
  { timestamps: true },
);

export type EndpointDoc = InferSchemaType<typeof endpointSchema>;
export const Endpoint = model('Endpoint', endpointSchema);
