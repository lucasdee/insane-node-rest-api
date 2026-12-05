import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { bearer } from '../helpers/tokens';

// Invalid requests fail before reaching the database: a query would fail on this empty
// client and answer 500. validation.db.test.ts sends valid ones at the limits to the database.
vi.mock('../../config/db', () => ({ prisma: {} }));

const validRegister = { username: 'alice', password: 'secret123', email: 'alice@example.com' };
const validLogin = { username: 'alice', password: 'secret123' };
const validItem = { title: 'Title', content: 'Content' };

/** A syntactically valid email address of exactly `length` characters. */
const emailOfLength = (length: number) =>
  `${'a'.repeat(64)}@${'b'.repeat(length - 64 - 1 - '.com'.length)}.com`;

type Case = [label: string, body: object, field: string];

const post = (path: string, body: object, auth: boolean) => {
  const req = request(app).post(path);
  if (auth) req.set('Authorization', bearer(1));
  return req.send(body);
};

describe.each([
  [
    '/auth/register',
    false,
    [
      ['a missing username', { ...validRegister, username: undefined }, 'body.username'],
      [
        'a username shorter than 3 characters',
        { ...validRegister, username: 'al' },
        'body.username',
      ],
      [
        'a username longer than 64 characters',
        { ...validRegister, username: 'a'.repeat(65) },
        'body.username',
      ],
      ['a non-string username', { ...validRegister, username: 123 }, 'body.username'],
      [
        'a password shorter than 6 characters',
        { ...validRegister, password: '12345' },
        'body.password',
      ],
      [
        'a password longer than 72 characters',
        { ...validRegister, password: 'p'.repeat(73) },
        'body.password',
      ],
      ['a missing email', { ...validRegister, email: undefined }, 'body.email'],
      ['an invalid email', { ...validRegister, email: 'not-an-email' }, 'body.email'],
      [
        'an email longer than 128 characters',
        { ...validRegister, email: emailOfLength(129) },
        'body.email',
      ],
      ['a non-string display name', { ...validRegister, displayName: 42 }, 'body.displayName'],
      [
        'a display name longer than 64 characters',
        { ...validRegister, displayName: 'a'.repeat(65) },
        'body.displayName',
      ],
      ['an unknown property', { ...validRegister, role: 'ADMIN' }, 'body.role'],
    ] as Case[],
  ],
  [
    '/auth/login',
    false,
    [
      ['an empty username', { ...validLogin, username: '' }, 'body.username'],
      [
        'a username longer than 64 characters',
        { ...validLogin, username: 'a'.repeat(65) },
        'body.username',
      ],
      ['an empty password', { ...validLogin, password: '' }, 'body.password'],
      [
        'a password longer than 72 characters',
        { ...validLogin, password: 'p'.repeat(73) },
        'body.password',
      ],
      ['a missing password', { username: 'alice' }, 'body.password'],
      ['an unknown property', { ...validLogin, remember: true }, 'body.remember'],
    ] as Case[],
  ],
  [
    '/items',
    true,
    [
      ['a title shorter than 3 characters', { ...validItem, title: 'ab' }, 'body.title'],
      [
        'a title longer than 128 characters',
        { ...validItem, title: 'a'.repeat(129) },
        'body.title',
      ],
      ['a non-string title', { ...validItem, title: 42 }, 'body.title'],
      ['content shorter than 3 characters', { ...validItem, content: 'ab' }, 'body.content'],
      [
        'content longer than 10000 characters',
        { ...validItem, content: 'a'.repeat(10_001) },
        'body.content',
      ],
      ['a missing title', { content: 'Content' }, 'body.title'],
      ['missing content', { title: 'Title' }, 'body.content'],
      ['an unknown property', { ...validItem, authorId: 99 }, 'body.authorId'],
    ] as Case[],
  ],
])('POST %s', (path, auth, cases) => {
  it.each(cases)('returns 422 for %s', async (_label, body, field) => {
    const res = await post(path, body, auth);

    expect(res.status).toBe(422);
    expect(res.body.message).toBe('Validation failed');
    expect(Object.keys(res.body.details)).toContain(field);
  });
});

describe('PATCH /items/{itemUuid}', () => {
  const patch = (body: object) =>
    request(app)
      .patch('/items/123e4567-e89b-12d3-a456-426614174000')
      .set('Authorization', bearer(1))
      .send(body);

  it.each([
    ['a title shorter than 3 characters', { title: 'ab' }, 'body.title'],
    ['a title longer than 128 characters', { title: 'a'.repeat(129) }, 'body.title'],
    ['a non-string title', { title: 42 }, 'body.title'],
    ['content shorter than 3 characters', { content: 'ab' }, 'body.content'],
    ['content longer than 10000 characters', { content: 'a'.repeat(10_001) }, 'body.content'],
    ['an unknown property', { title: 'Title', authorId: 2 }, 'body.authorId'],
  ])('returns 422 for %s', async (_label, body, field) => {
    const res = await patch(body);

    expect(res.status).toBe(422);
    expect(res.body.message).toBe('Validation failed');
    expect(Object.keys(res.body.details)).toContain(field);
  });
});

describe('maximum lengths', () => {
  it('explains which limit was exceeded', async () => {
    const res = await post('/items', { ...validItem, title: 'a'.repeat(129) }, true);

    expect(res.body.details['body.title'].message).toBe(
      'Please provide a title that is at most 128 characters long',
    );
  });

  it.each([
    ['/auth/register', validRegister],
    ['/auth/login', validLogin],
  ])('rejects a password within 72 characters but over 72 bytes on %s', async (path, body) => {
    const res = await post(path, { ...body, password: 'ł'.repeat(37) }, false);

    expect(res.status).toBe(422);
    expect(res.body.message).toBe('Validation failed');
    expect(Object.keys(res.body.details)).toEqual(['body.password']);
  });
});
