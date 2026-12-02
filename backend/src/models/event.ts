import { Schema, model } from 'mongoose';

const eventSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    eventType: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    idempotencyKey: String,
    // TTL: set at write time from the project's retentionDays
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
eventSchema.index({ projectId: 1, createdAt: -1, _id: -1 });
eventSchema.index({ projectId: 1, eventType: 1, createdAt: -1 });
// unique per project, only when a key was supplied
eventSchema.index(
  { projectId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const Event = model('Event', eventSchema);

const deliverySchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    eventId: { type: Schema.Types.ObjectId, ref: 'Event', required: true },
    endpointId: { type: Schema.Types.ObjectId, ref: 'Endpoint', required: true },
    eventType: { type: String, required: true }, // denormalised for log filtering
    status: {
      type: String,
      enum: ['pending', 'delivering', 'succeeded', 'failed', 'retrying', 'dead'],
      default: 'pending',
    },
    attemptCount: { type: Number, default: 0 },
    nextAttemptAt: Date,
    lastResponseStatus: Number,
    lastError: String,
    lastDurationMs: Number,
    completedAt: Date,
    // when a worker claimed it; a stale claim means the worker died mid-attempt
    claimedAt: Date,
    // attempts made before the latest manual retry, so a replay gets a fresh retry budget
    retryBaseAttempt: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: true },
);
deliverySchema.index({ status: 1, nextAttemptAt: 1 }); // sweeper
deliverySchema.index({ projectId: 1, status: 1, createdAt: -1, _id: -1 });
deliverySchema.index({ projectId: 1, endpointId: 1, createdAt: -1, _id: -1 });
deliverySchema.index({ projectId: 1, eventType: 1, createdAt: -1 });
deliverySchema.index({ eventId: 1 });

export const Delivery = model('Delivery', deliverySchema);

const attemptSchema = new Schema(
  {
    projectId: { type: Schema.Types.ObjectId, required: true },
    deliveryId: { type: Schema.Types.ObjectId, ref: 'Delivery', required: true },
    endpointId: { type: Schema.Types.ObjectId, ref: 'Endpoint', required: true },
    attempt: { type: Number, required: true },
    success: { type: Boolean, required: true },
    requestHeaders: { type: Map, of: String },
    requestBody: String,
    responseStatus: Number,
    responseHeaders: { type: Map, of: String },
    responseBody: String, // truncated to 10 KB
    durationMs: Number,
    error: { _id: false, type: { type: String }, message: String },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
attemptSchema.index({ deliveryId: 1, attempt: 1 });
attemptSchema.index({ projectId: 1, endpointId: 1, createdAt: -1 });
attemptSchema.index({ projectId: 1, createdAt: -1 });

export const DeliveryAttempt = model('DeliveryAttempt', attemptSchema);
