import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../app';
import type { User } from '../../generated/prisma/client';
import { memoIdOf, prisma, seedRefreshToken, seedUser, snapshotDb } from '../helpers/test-db';
import { bearer } from '../helpers/tokens';

const PASSWORD = 'secret123';

// A low cost keeps the tests fast; bcrypt.compare reads the cost from the hash.
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

let alice: User;
let bob: User;
let carol: User;

const deleteAccount = (user: User, body: object = { password: PASSWORD }) =>
  request(app).delete('/users/me').set('Authorization', bearer(user.id)).send(body);

const createMemo = async (user: User, title: string, tags?: string[]) => {
  const res = await request(app)
    .post('/memos/create')
    .set('Authorization', bearer(user.id))
    .send({ title, content: `${title} content`, tags });
  expect(res.status).toBe(201);
  return res.body.uuid as string;
};

const assign = async (by: User, memoUuid: string, to: User, role?: string) => {
  const res = await request(app)
    .post('/memos/assign')
    .set('Authorization', bearer(by.id))
    .send({ memoUuid, userUuid: to.uuid, role });
  expect(res.status).toBe(201);
};

/** Who is assigned to the memo, and by whom, as `assignee<-assigner` usernames, sorted. */
const assignments = async (uuid: string) =>
  (
    await prisma.memoOnUser.findMany({
      where: { memo: { uuid } },
      select: { user: { select: { username: true } }, assignedBy: { select: { username: true } } },
    })
  )
    .map((l) => `${l.user.username}<-${l.assignedBy.username}`)
    .sort();

const usernames = async () =>
  (await prisma.user.findMany({ select: { username: true } })).map((u) => u.username).sort();

beforeEach(async () => {
  alice = await seedUser({ username: 'alice', password: passwordHash });
  bob = await seedUser({ username: 'bob', password: passwordHash });
  carol = await seedUser({ username: 'carol', password: passwordHash });
});

describe('DELETE /users/me', () => {
  /**
   * alice writes A1 and shares it with bob. bob writes B1, makes alice one of its
   * ADMINs, and alice shares it with carol. carol writes C1 and shares it with bob.
   */
  const seedMemos = async () => {
    const a1 = await createMemo(alice, 'Memo A1', ['work', 'shared']);
    await assign(alice, a1, bob);
    const b1 = await createMemo(bob, 'Memo B1', ['work']);
    await assign(bob, b1, alice, 'ADMIN');
    await assign(alice, b1, carol);
    const c1 = await createMemo(carol, 'Memo C1', ['home']);
    await assign(carol, c1, bob);
    return { a1, b1, c1 };
  };

  it('deletes the account with its memos and every assignment it made or has', async () => {
    const { a1, b1, c1 } = await seedMemos();
    const a1Id = (await memoIdOf(a1))!;
    await seedRefreshToken(alice);
    await seedRefreshToken(alice);
    await seedRefreshToken(bob);

    const res = await deleteAccount(alice);

    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']).toEqual([
      expect.stringMatching(/^refreshToken=;.*Max-Age=0/),
    ]);

    expect(await usernames()).toEqual(['bob', 'carol']);
    // Her memo goes for everyone, with all of its assignments and tag links.
    expect(await memoIdOf(a1)).toBeUndefined();
    expect(await prisma.memoOnUser.findMany({ where: { memoId: a1Id } })).toEqual([]);
    expect(await prisma.memoOnTag.findMany({ where: { memoId: a1Id } })).toEqual([]);
    // On bob's memo, her own assignment and the one she made go; bob stays its author.
    expect(await assignments(b1)).toEqual(['bob<-bob']);
    // carol's memo is untouched.
    expect(await assignments(c1)).toEqual(['bob<-carol', 'carol<-carol']);
    // Her sessions end; others' stay.
    expect((await prisma.refreshToken.findMany()).map((t) => t.userId)).toEqual([bob.id]);
    // Tags stay, as other memos may use them.
    expect((await prisma.tag.findMany()).map((t) => t.name).sort()).toEqual([
      'home',
      'shared',
      'work',
    ]);
  });

  it('leaves the other users their memos in their lists', async () => {
    const { b1, c1 } = await seedMemos();

    expect((await deleteAccount(alice)).status).toBe(204);

    const bobs = await request(app).get('/memos').set('Authorization', bearer(bob.id));
    expect(bobs.body.map((l: { memo: { uuid: string } }) => l.memo.uuid).sort()).toEqual(
      [b1, c1].sort(),
    );
    const carols = await request(app).get('/memos').set('Authorization', bearer(carol.id));
    expect(carols.body.map((l: { memo: { uuid: string } }) => l.memo.uuid)).toEqual([c1]);
  });

  it('finds no account any more with an access token issued before', async () => {
    expect((await deleteAccount(alice)).status).toBe(204);

    const me = await request(app).get('/users/me').set('Authorization', bearer(alice.id));
    expect(me.status).toBe(404);
  });

  it('rejects a wrong password with 403 and deletes nothing', async () => {
    const { a1, b1 } = await seedMemos();
    await seedRefreshToken(alice);
    const before = await snapshotDb();

    const res = await deleteAccount(alice, { password: 'wrong-password' });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'Incorrect password' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await snapshotDb()).toEqual(before);
    expect(await memoIdOf(a1)).toBeDefined();
    expect(await assignments(b1)).toContain('carol<-alice');
  });

  it.each([
    ['without a password', {}],
    ['with an empty password', { password: '' }],
    ['with a password that is not a string', { password: 123 }],
    ['with a password longer than 72 characters', { password: 'x'.repeat(73) }],
    ['with a password longer than 72 bytes', { password: 'ł'.repeat(37) }],
  ])('returns 422 %s and deletes nothing', async (_label, body) => {
    const res = await deleteAccount(alice, body);

    expect(res.status).toBe(422);
    expect(await prisma.user.count()).toBe(3);
  });

  it('returns 401 without an access token', async () => {
    const res = await request(app).delete('/users/me').send({ password: PASSWORD });

    expect(res.status).toBe(401);
    expect(await prisma.user.count()).toBe(3);
  });

  it('deletes two accounts that share memos at the same time', async () => {
    // alice and bob have each assigned a memo to the other, so both deletions lock the
    // same assignments; the one the database rolls back as a deadlock is run again.
    const { c1 } = await seedMemos();

    const [aliceRes, bobRes] = await Promise.all([deleteAccount(alice), deleteAccount(bob)]);

    expect([aliceRes.status, bobRes.status]).toEqual([204, 204]);
    expect(await usernames()).toEqual(['carol']);
    // Only carol's own memo is left, without bob's assignment to it.
    expect(await prisma.memo.count()).toBe(1);
    expect(await assignments(c1)).toEqual(['carol<-carol']);
  });

  it('returns 404 when the account is already gone', async () => {
    expect((await deleteAccount(alice)).status).toBe(204);

    const res = await deleteAccount(alice);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'User not found' });
  });
});
