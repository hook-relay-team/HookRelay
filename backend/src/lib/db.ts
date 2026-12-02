import mongoose from 'mongoose';
import { env } from '../config/env.js';

export async function connectDb(uri = env.MONGO_URI) {
  await mongoose.connect(uri);
  // Build indexes (TTL, unique) up front so they exist before the first write.
  await mongoose.syncIndexes();
}

export const disconnectDb = () => mongoose.disconnect();
