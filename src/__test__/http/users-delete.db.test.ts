import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import app from '../../app';
import type { User } from '../../generated/prisma/client';
import { prisma, seedItem, seedRefreshToken, seedUser, snapshotDb } from '../helpers/test-db';
import { bearer } from '../helpers/tokens';

const PASSWORD = 'secret123';

// A low cost keeps the tests fast; bcrypt.compare reads the cost from the hash.
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

let alice: User;
let bob: User;
let carol: User;

const deleteAccount = (user: User, body: object = { password: PASSWORD }) =>
  request(app).delete('/users/me').set('Authorization', bearer(user.id)).send(body);

const usernames = async () =>
  (await prisma.user.findMany({ select: { username: true } })).map((u) => u.username).sort();

beforeEach(async () => {
  alice = await seedUser({ username: 'alice', password: passwordHash });
  bob = await seedUser({ username: 'bob', password: passwordHash });
  carol = await seedUser({ username: 'carol', password: passwordHash });
});

describe('DELETE /users/me', () => {
  /** The titles of the user's items, sorted. */
  const itemTitles = async (user: User) =>
    (await prisma.item.findMany({ where: { authorId: user.id }, select: { title: true } }))
      .map((i) => i.title)
      .sort();

  it('deletes the account with its items and sessions, and nobody else’s', async () => {
    await seedItem(alice, { title: 'A1' });
    await seedItem(alice, { title: 'A2' });
    await seedItem(bob, { title: 'B1' });
    await seedRefreshToken(alice);
    await seedRefreshToken(alice);
    await seedRefreshToken(bob);

    const res = await deleteAccount(alice);

    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']).toEqual([
      expect.stringMatching(/^refreshToken=;.*Max-Age=0/),
    ]);

    expect(await usernames()).toEqual(['bob', 'carol']);
    expect(await itemTitles(alice)).toEqual([]);
    expect((await prisma.item.findMany()).map((i) => i.title)).toEqual(['B1']);
    // Her sessions end; others' stay.
    expect((await prisma.refreshToken.findMany()).map((t) => t.userId)).toEqual([bob.id]);
  });

  it('leaves the other users their items in their lists', async () => {
    await seedItem(alice, { title: 'A1' });
    await seedItem(bob, { title: 'B1' });

    expect((await deleteAccount(alice)).status).toBe(204);

    const bobs = await request(app).get('/items').set('Authorization', bearer(bob.id));
    expect(bobs.body.map((i: { title: string }) => i.title)).toEqual(['B1']);
  });

  it('finds no account any more with an access token issued before', async () => {
    expect((await deleteAccount(alice)).status).toBe(204);

    const me = await request(app).get('/users/me').set('Authorization', bearer(alice.id));
    expect(me.status).toBe(404);
  });

  it('rejects a wrong password with 403 and deletes nothing', async () => {
    await seedItem(alice);
    await seedRefreshToken(alice);
    const before = await snapshotDb();

    const res = await deleteAccount(alice, { password: 'wrong-password' });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: 'Incorrect password' });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await snapshotDb()).toEqual(before);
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

  it('deletes two accounts with items at the same time', async () => {
    await seedItem(alice);
    await seedItem(bob);
    await seedItem(carol, { title: 'C1' });

    const [aliceRes, bobRes] = await Promise.all([deleteAccount(alice), deleteAccount(bob)]);

    expect([aliceRes.status, bobRes.status]).toEqual([204, 204]);
    expect(await usernames()).toEqual(['carol']);
    expect((await prisma.item.findMany()).map((i) => i.title)).toEqual(['C1']);
  });

  it('returns 404 when the account is already gone', async () => {
    expect((await deleteAccount(alice)).status).toBe(204);

    const res = await deleteAccount(alice);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: 'User not found' });
  });
});
