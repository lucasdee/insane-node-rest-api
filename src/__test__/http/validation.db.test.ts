import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { bearer } from '../helpers/tokens';
import { seedUser } from '../helpers/test-db';

// Values at their limits pass validation and reach the database, whose columns must be wide
// enough for them. validation.test.ts checks that values over the limits are rejected.

const validRegister = { username: 'alice', password: 'secret123', email: 'alice@example.com' };

/** `count` distinct valid tag names. */
const tagList = (count: number) => Array.from({ length: count }, (_, i) => `tag${i}`);

/** A syntactically valid email address of exactly `length` characters. */
const emailOfLength = (length: number) =>
  `${'a'.repeat(64)}@${'b'.repeat(length - 64 - 1 - '.com'.length)}.com`;

const post = (path: string, body: object) => request(app).post(path).send(body);

describe('values at their maximum lengths', () => {
  it('accepts a registration with every field at its limit', async () => {
    const res = await post('/auth/register', {
      username: 'u'.repeat(64),
      password: 'p'.repeat(72),
      email: emailOfLength(128),
      displayName: 'd'.repeat(64),
    });

    expect(res.status).toBe(201);
    expect(res.body.email).toHaveLength(128);
  });

  it('lets a 64-character username and 72-character password through to the credential check', async () => {
    const res = await post('/auth/login', { username: 'u'.repeat(64), password: 'p'.repeat(72) });

    expect(res.status).toBe(401);
  });

  it('registers and logs in with a multi-byte password of exactly 72 bytes', async () => {
    const password = 'ł'.repeat(36);

    const registered = await post('/auth/register', { ...validRegister, password });
    const loggedIn = await post('/auth/login', { username: 'alice', password });

    expect(registered.status).toBe(201);
    expect(loggedIn.status).toBe(200);
  });

  it('accepts a memo with title and content at their limits', async () => {
    const author = await seedUser();

    const res = await request(app)
      .post('/memos/create')
      .set('Authorization', bearer(author.id))
      .send({ title: 't'.repeat(128), content: 'c'.repeat(10_000) });

    expect(res.status).toBe(201);
    expect(res.body.content).toHaveLength(10_000);
  });

  it('accepts a memo with 10 tags of 32 characters', async () => {
    const author = await seedUser();
    const tags = tagList(10).map((t) => t.padEnd(32, 'x'));

    const res = await request(app)
      .post('/memos/create')
      .set('Authorization', bearer(author.id))
      .send({ title: 'Title', content: 'Content', tags });

    expect(res.status).toBe(201);
    expect(res.body.tags).toEqual([...tags].sort());
  });
});
