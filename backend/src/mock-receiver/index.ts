import { createMockReceiver } from './app.js';

const port = Number(process.env.MOCK_RECEIVER_PORT ?? 4100);
createMockReceiver().listen(port, () => {
  console.log(`Mock receiver listening on http://localhost:${port}`);
  console.log(
    'POST any path. Try ?status=500, ?delay=3000, ?failRate=0.5, ?status=429&retryAfter=30',
  );
  console.log(
    'Verify signatures with ?secret=whsec_... or MOCK_RECEIVER_SECRET. Inspect: GET /received',
  );
});
