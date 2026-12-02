import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { prisma } from '../helpers/test-db';

// Usernames are case-sensitive and stored in Unicode NFC. Emails are stored lowercased in NFC,
// so they stay unique regardless of case although the users table compares bytes.

const register = (username: string, email: string, password = 'secret123') =>
  request(app).post('/auth/register').send({ username, password, email });

const login = (username: string, password = 'secret123') =>
  request(app).post('/auth/login').send({ username, password });

/** 'René' with the accent as one code point (NFC) and as 'e' plus a combining accent. */
const RENE_NFC = 'René';
const RENE_NFD = 'René';

describe('usernames', () => {
  it('registers usernames that differ only in case as different users', async () => {
    expect((await register('alice', 'alice@example.com', 'alice-pass')).status).toBe(201);

    const res = await register('Alice', 'other@example.com', 'other-pass');

    expect(res.status).toBe(201);
    expect(res.body.username).toBe('Alice');
    expect((await login('alice', 'alice-pass')).status).toBe(200);
    expect((await login('Alice', 'other-pass')).status).toBe(200);
    expect((await login('Alice', 'alice-pass')).status).toBe(401);
  });

  it('does not log in with the username in another case', async () => {
    await register('alice', 'alice@example.com');

    expect((await login('ALICE')).status).toBe(401);
  });

  it('treats the two Unicode forms of one username as the same user', async () => {
    const registered = await register(RENE_NFD, 'rene@example.com');

    expect(registered.status).toBe(201);
    expect(registered.body.username).toBe(RENE_NFC);
    expect((await register(RENE_NFC, 'other@example.com')).status).toBe(409);
    expect((await login(RENE_NFC)).status).toBe(200);
    expect((await login(RENE_NFD)).status).toBe(200);
  });
});

describe('username length', () => {
  it.each([
    // 4 characters as sent: 'éé' after NFC.
    ['NFC shortens below the minimum', 'éé', 'at least 3'],
    // 33 characters as sent: DEVANAGARI LETTER QA becomes two code points each in NFC.
    ['NFC lengthens beyond the maximum', 'क़'.repeat(33), 'at most 64'],
  ])('returns 422 for a name that %s', async (_label, username, limit) => {
    const res = await register(username, 'someone@example.com');

    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      message: 'Validation failed',
      details: {
        'body.username': {
          message: `Please provide a username that is ${limit} characters long`,
        },
      },
    });
  });
});

describe('emails', () => {
  it('rejects an email that is taken in another case', async () => {
    await register('alice', 'alice@example.com');

    expect((await register('bob', 'Alice@Example.COM')).status).toBe(409);
  });

  it('rejects an email that is taken in another case and Unicode encoding', async () => {
    // 'é' as one code point, then as 'E' plus a combining acute accent.
    await register('alice', 'z\u00e9@example.com');

    expect((await register('bob', 'ZE\u0301@example.com')).status).toBe(409);
  });

  it('stores and returns the email lowercased', async () => {
    const res = await register('alice', 'Alice@Example.COM');

    expect(res.status).toBe(201);
    expect(res.body.email).toBe('alice@example.com');
    expect(await prisma.user.findMany({ select: { email: true } })).toEqual([
      { email: 'alice@example.com' },
    ]);
  });

  it('rejects with 422 an email that lowercasing makes too long', async () => {
    const domain = '@example.com';
    // 'İ' (U+0130) lowercases to 'i' plus a combining dot, so 128 characters become 129.
    const email = 'İ' + 'a'.repeat(128 - domain.length - 1) + domain;
    expect(email).toHaveLength(128);

    const res = await register('alice', email);

    expect(res.status).toBe(422);
    expect(res.body).toEqual({
      message: 'Validation failed',
      details: {
        'body.email': {
          message: 'Please provide an email address that is at most 128 characters long',
        },
      },
    });
  });
});
