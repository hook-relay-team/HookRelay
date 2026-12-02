import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('express.static', () => {
  const app = createApp();

  it('serves the API landing page at / and its stylesheet', async () => {
    const page = await request(app).get('/').expect(200);
    expect(page.headers['content-type']).toMatch(/text\/html/);
    expect(page.text).toContain('HookRelay API');
    expect(page.text).toContain('/api/docs');
    const css = await request(app).get('/styles.css').expect(200);
    expect(css.headers['content-type']).toMatch(/text\/css/);
  });

  it('still answers unknown paths with the JSON 404, not the page', async () => {
    const res = await request(app).get('/nope').expect(404);
    expect(res.headers['content-type']).toMatch(/json/);
  });
});
