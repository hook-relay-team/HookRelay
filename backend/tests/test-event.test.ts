import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Local receiver is on 127.0.0.1, so this file runs with private targets allowed.
vi.hoisted(() => {
  process.env.ALLOW_PRIVATE_TARGETS = 'true';
});
vi.mock('../src/queues/delivery.queue.js', () => ({ enqueueDelivery: vi.fn(async () => {}) }));

import { verify } from '../src/lib/signing.js';
import { clearDb, credentials, newAgent, startDb, stopDb } from './helpers.js';

interface Seen {
  headers: http.IncomingHttpHeaders;
  body: string;
}
let server: http.Server;
let baseUrl = '';
const seen: Seen[] = [];

beforeAll(async () => {
  await startDb();
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      seen.push({ headers: req.headers, body });
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/redirect') {
        res.writeHead(302, { location: '/ok' }).end();
      } else if (url.pathname === '/slow') {
        setTimeout(() => res.end('late'), 3000);
      } else if (url.pathname === '/big') {
        res.end('y'.repeat(50_000));
      } else if (url.pathname === '/fail') {
        res.writeHead(500).end('boom');
      } else res.end('ok');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await stopDb();
});

async function endpointFor(path: string, extra: object = {}) {
  await clearDb();
  const agent = newAgent();
  await agent.post('/api/auth/signup').send(credentials).expect(201);
  const projectId = (await agent.post('/api/projects').send({ name: 'P' })).body.project.id;
  const base = `/api/projects/${projectId}/endpoints`;
  const ep = (
    await agent
      .post(base)
      .send({ url: baseUrl + path, ...extra })
      .expect(201)
  ).body.endpoint;
  return { agent, base, ep };
}

describe('send test event', () => {
  it('delivers a signed request with custom headers and reports success', async () => {
    const { agent, base, ep } = await endpointFor('/ok', {
      headers: [
        { key: 'X-Team', value: 'billing' },
        { key: 'webhook-signature', value: 'forged' },
      ],
    });
    const { body } = await agent.post(`${base}/${ep.id}/test`).send({}).expect(200);
    expect(body.result).toMatchObject({
      success: true,
      status: 200,
      responseBody: 'ok',
      error: null,
    });

    const got = seen.at(-1)!;
    expect(got.headers['x-team']).toBe('billing');
    expect(got.headers['webhook-signature']).not.toBe('forged'); // reserved headers can't be overridden
    expect(
      verify(
        [ep.secret],
        {
          id: got.headers['webhook-id'] as string,
          timestamp: got.headers['webhook-timestamp'] as string,
          signature: got.headers['webhook-signature'] as string,
        },
        got.body,
      ),
    ).toBe(true);
    expect(JSON.parse(got.body).type).toBe('endpoint.test');
  });

  it('sends both signatures during the rotation grace period', async () => {
    const { agent, base, ep } = await endpointFor('/ok');
    const rotated = (await agent.post(`${base}/${ep.id}/rotate-secret`).expect(200)).body;
    await agent.post(`${base}/${ep.id}/test`).send({}).expect(200);
    const got = seen.at(-1)!;
    const sigs = (got.headers['webhook-signature'] as string).split(' ');
    expect(sigs).toHaveLength(2);
    const h = {
      id: got.headers['webhook-id'] as string,
      timestamp: got.headers['webhook-timestamp'] as string,
      signature: got.headers['webhook-signature'] as string,
    };
    expect(verify([rotated.secret], h, got.body)).toBe(true);
    expect(verify([rotated.previousSecret], h, got.body)).toBe(true);
  });

  it('reports failures inline: 500, redirect (not followed), timeout, refused', async () => {
    const f = await endpointFor('/fail');
    const r500 = (await f.agent.post(`${f.base}/${f.ep.id}/test`).send({})).body.result;
    expect(r500).toMatchObject({ success: false, status: 500, responseBody: 'boom' });

    const redir = await endpointFor('/redirect');
    const rr = (await redir.agent.post(`${redir.base}/${redir.ep.id}/test`).send({})).body.result;
    expect(rr).toMatchObject({ success: false, status: 302 });
    expect(seen.at(-1)!.headers['webhook-id']).toBeTruthy(); // /ok was never requested: no redirect followed
    expect(
      seen.filter((s) => s.body === '' && s.headers['user-agent'] === 'HookRelay/1.0'),
    ).toHaveLength(0);

    const slow = await endpointFor('/slow', { timeoutMs: 1000 });
    const rs = (await slow.agent.post(`${slow.base}/${slow.ep.id}/test`).send({})).body.result;
    expect(rs.success).toBe(false);
    expect(rs.error.type).toBe('timeout');

    const dead = await endpointFor('/x');
    const { Endpoint } = await import('../src/models/endpoint.js');
    await Endpoint.updateOne({ _id: dead.ep.id }, { url: 'http://127.0.0.1:1/hook' });
    const rd = (await dead.agent.post(`${dead.base}/${dead.ep.id}/test`).send({})).body.result;
    expect(rd.error.type).toBe('connection_refused');
  });

  it('truncates response bodies to 10 KB', async () => {
    const { agent, base, ep } = await endpointFor('/big');
    const { result } = (await agent.post(`${base}/${ep.id}/test`).send({})).body;
    expect(result.responseBody.length).toBe(10 * 1024);
  });
});
