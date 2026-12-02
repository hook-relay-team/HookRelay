import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createMockReceiver } from '../src/mock-receiver/app.js';
import { generateSecret, sign } from '../src/lib/signing.js';

const signed = (secret: string, body: string, ts = Math.floor(Date.now() / 1000)) => ({
  'content-type': 'application/json',
  'webhook-id': 'msg_1',
  'webhook-timestamp': String(ts),
  'webhook-signature': sign(secret, 'msg_1', ts, body),
});

describe('mock receiver', () => {
  const body = JSON.stringify({ hello: 'world' });

  it('verifies signatures against the secret query param', async () => {
    const app = createMockReceiver(() => {});
    const secret = generateSecret();
    const ok = await request(app)
      .post('/hook')
      .query({ secret })
      .set(signed(secret, body))
      .send(body);
    expect(ok.status).toBe(200);
    expect(ok.body.signature).toBe('valid');

    const tampered = await request(app)
      .post('/hook')
      .query({ secret })
      .set(signed(secret, body))
      .send(body + ' ');
    expect(tampered.body.signature).toBe('invalid');

    const wrong = await request(app)
      .post('/hook')
      .query({ secret: generateSecret() })
      .set(signed(secret, body))
      .send(body);
    expect(wrong.body.signature).toBe('invalid');

    const old = await request(app)
      .post('/hook')
      .query({ secret })
      .set(signed(secret, body, 1_000_000))
      .send(body);
    expect(old.body.signature).toBe('invalid'); // outside the 5 minute tolerance

    const none = await request(app).post('/hook').set(signed(secret, body)).send(body);
    expect(none.body.signature).toBe('missing-secret');

    const two = await request(app)
      .post('/hook')
      .query({ secret: `${generateSecret()},${secret}` })
      .set(signed(secret, body))
      .send(body);
    expect(two.body.signature).toBe('valid'); // any listed secret may match (rotation)
  });

  it('can be told to fail, rate limit, or stall', async () => {
    const app = createMockReceiver(() => {});
    expect((await request(app).post('/x?status=500').send('{}')).status).toBe(500);
    const limited = await request(app).post('/x?status=429&retryAfter=30').send('{}');
    expect(limited.status).toBe(429);
    expect(limited.get('retry-after')).toBe('30');
    expect((await request(app).post('/x?failRate=1').send('{}')).status).toBe(500);
    expect((await request(app).post('/x?failRate=0').send('{}')).status).toBe(200);
    const t = Date.now();
    await request(app).post('/x?delay=150').send('{}');
    expect(Date.now() - t).toBeGreaterThanOrEqual(140);
  });

  it('records what it received and can be cleared', async () => {
    const app = createMockReceiver(() => {});
    await request(app)
      .post('/billing?status=502')
      .set('content-type', 'application/json')
      .send(body);
    const { received } = (await request(app).get('/received')).body;
    expect(received[0]).toMatchObject({ path: '/billing', body, respondedWith: 502 });
    expect(received[0].headers['content-type']).toBe('application/json');
    await request(app).delete('/received').expect(204);
    expect((await request(app).get('/received')).body.received).toHaveLength(0);
  });
});
