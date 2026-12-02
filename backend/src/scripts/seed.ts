import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../lib/db.js';
import { seedDemo } from './seed-demo.js';

await connectDb();
const r = await seedDemo({ log: console.log });
await disconnectDb();

console.log(`
Demo ready.
  Log in:      ${r.email} / ${r.password}
  Project ID:  ${r.projectId}
  API key:     ${r.apiKey}   (shown once; seeding again creates a new one)

Send a live event (needs the API, worker and mock receiver running):
  curl -X POST http://localhost:${env.PORT}/api/v1/events \\
    -H "Authorization: Bearer ${r.apiKey}" -H "Content-Type: application/json" \\
    -d '{"eventType":"invoice.paid","payload":{"invoiceId":"inv_demo","amount":4900}}'

Billing endpoint signing secret (verify with the mock receiver via ?secret=):
  ${Object.entries(r.secrets).find(([url]) => url.includes('/billing'))?.[1]}
`);
