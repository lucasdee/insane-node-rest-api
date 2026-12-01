import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../app';

// health.test.ts covers the liveness probe and an unreachable database with a mocked client.
describe('GET /health/ready', () => {
  it('returns 200 when the database answers', async () => {
    const res = await request(app).get('/health/ready');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(res.headers['cache-control']).toBe('no-store');
  });
});
