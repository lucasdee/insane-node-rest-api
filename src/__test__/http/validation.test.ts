import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import app from '../../app';
import { bearer } from '../helpers/tokens';

// Invalid requests fail before reaching the database: a query would fail on this empty
// client and answer 500. validation.db.test.ts sends valid ones at the limits to the database.
vi.mock('../../config/db', () => ({ prisma: {} }));

const validRegister = { username: 'alice', password: 'secret123', email: 'alice@example.com' };
const validLogin = { username: 'alice', password: 'secret123' };
const validMemo = { title: 'Title', content: 'Content' };
const validAssign = {
  memoUuid: '123e4567-e89b-12d3-a456-426614174000',
  userUuid: '9b2d7c1e-4f3a-4b6c-9d8e-7f6a5b4c3d2e',
};

/** `count` distinct valid tag names. */
const tagList = (count: number) => Array.from({ length: count }, (_, i) => `tag${i}`);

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
    '/memos/create',
    true,
    [
      ['a title shorter than 3 characters', { ...validMemo, title: 'ab' }, 'body.title'],
      [
        'a title longer than 128 characters',
        { ...validMemo, title: 'a'.repeat(129) },
        'body.title',
      ],
      ['content shorter than 3 characters', { ...validMemo, content: 'ab' }, 'body.content'],
      [
        'content longer than 10000 characters',
        { ...validMemo, content: 'a'.repeat(10_001) },
        'body.content',
      ],
      ['a missing title', { content: 'Content' }, 'body.title'],
      ['an unknown property', { ...validMemo, authorId: 99 }, 'body.authorId'],
      ['a non-string tag', { ...validMemo, tags: [42] }, 'body.tags.$0'],
      ['more than 10 tags', { ...validMemo, tags: tagList(11) }, 'body.tags'],
      ['a tag with a space', { ...validMemo, tags: ['ok', 'has space'] }, 'body.tags.$1'],
      ['a tag longer than 32 characters', { ...validMemo, tags: ['t'.repeat(33)] }, 'body.tags.$0'],
      ['an empty tag', { ...validMemo, tags: [''] }, 'body.tags.$0'],
      ['a tag starting with "-"', { ...validMemo, tags: ['-home'] }, 'body.tags.$0'],
    ] as Case[],
  ],
  [
    '/memos/assign',
    true,
    [
      [
        'a memoUuid that is not a uuid',
        { ...validAssign, memoUuid: 'not-a-uuid' },
        'body.memoUuid',
      ],
      ['a numeric memoUuid', { ...validAssign, memoUuid: 1 }, 'body.memoUuid'],
      [
        'a userUuid with trailing characters',
        { ...validAssign, userUuid: `${validAssign.userUuid}x` },
        'body.userUuid',
      ],
      ['a missing userUuid', { memoUuid: validAssign.memoUuid }, 'body.userUuid'],
      [
        'the old numeric userId field',
        { memoUuid: validAssign.memoUuid, userId: 2 },
        'body.userId',
      ],
      ['an unknown role', { ...validAssign, role: 'OWNER' }, 'body.role'],
      ['a lowercase role', { ...validAssign, role: 'admin' }, 'body.role'],
      ['a non-string role', { ...validAssign, role: 2 }, 'body.role'],
      ['an unknown property', { ...validAssign, assignedById: 1 }, 'body.assignedById'],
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

describe('PATCH /memos/{memoUuid}', () => {
  const patch = (body: object) =>
    request(app)
      .patch('/memos/123e4567-e89b-12d3-a456-426614174000')
      .set('Authorization', bearer(1))
      .send(body);

  it.each([
    ['a title shorter than 3 characters', { title: 'ab' }, 'body.title'],
    ['a title longer than 128 characters', { title: 'a'.repeat(129) }, 'body.title'],
    ['a non-string title', { title: 42 }, 'body.title'],
    ['content shorter than 3 characters', { content: 'ab' }, 'body.content'],
    ['content longer than 10000 characters', { content: 'a'.repeat(10_001) }, 'body.content'],
    ['more than 10 tags', { tags: tagList(11) }, 'body.tags'],
    ['a tag with a space', { tags: ['has space'] }, 'body.tags.$0'],
    ['an unknown property', { title: 'Title', authorId: 2 }, 'body.authorId'],
    ['an expected version of 0', { title: 'Title', expectedVersion: 0 }, 'body.expectedVersion'],
    ['a fractional expected version', { expectedVersion: 1.5 }, 'body.expectedVersion'],
    ['a non-numeric expected version', { expectedVersion: 'x' }, 'body.expectedVersion'],
  ])('returns 422 for %s', async (_label, body, field) => {
    const res = await patch(body);

    expect(res.status).toBe(422);
    expect(res.body.message).toBe('Validation failed');
    expect(Object.keys(res.body.details)).toContain(field);
  });
});

describe('GET /memos query', () => {
  const get = (query: string) =>
    request(app).get(`/memos?${query}`).set('Authorization', bearer(1));

  it.each([
    ['an unknown match mode', 'match=some', 'match'],
    ['an invalid tag', 'tags=a%20b', 'tags.$0'],
    [
      'more than 10 tags',
      tagList(11)
        .map((t) => `tags=${t}`)
        .join('&'),
      'tags',
    ],
  ])('returns 422 for %s', async (_label, query, field) => {
    const res = await get(query);

    expect(res.status).toBe(422);
    expect(Object.keys(res.body.details)).toContain(field);
  });
});

describe('maximum lengths', () => {
  it('explains which limit was exceeded', async () => {
    const res = await post('/memos/create', { ...validMemo, title: 'a'.repeat(129) }, true);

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
