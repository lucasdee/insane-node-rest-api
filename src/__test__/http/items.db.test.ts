import { describe, it, expect, beforeEach } from 'vitest';
import { randomUUID } from 'crypto';
import request from 'supertest';
import app from '../../app';
import type { User } from '../../generated/prisma/client';
import { prisma, seedItem, seedUser, snapshotDb } from '../helpers/test-db';
import { bearer } from '../helpers/tokens';

let alice: User;
let bob: User;

const NO_ACCESS = { message: 'Item not found or you do not have access to it' };
const ITEM_KEYS = ['content', 'createdAt', 'title', 'updatedAt', 'uuid'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LONG_AGO = new Date('2026-01-01T00:00:00.000Z');

const listItems = (user: User) => request(app).get('/items').set('Authorization', bearer(user.id));

const createItem = (user: User, body: object = { title: 'Shopping', content: 'Milk, eggs' }) =>
  request(app).post('/items').set('Authorization', bearer(user.id)).send(body);

const getItem = (user: User, itemUuid: string) =>
  request(app).get(`/items/${itemUuid}`).set('Authorization', bearer(user.id));

const patchItem = (user: User, itemUuid: string, changes: object) =>
  request(app).patch(`/items/${itemUuid}`).set('Authorization', bearer(user.id)).send(changes);

const deleteItem = (user: User, itemUuid: string) =>
  request(app).delete(`/items/${itemUuid}`).set('Authorization', bearer(user.id));

beforeEach(async () => {
  alice = await seedUser({ username: 'alice' });
  bob = await seedUser({ username: 'bob' });
});

describe('authentication', () => {
  it.each([
    ['GET', '/items'],
    ['POST', '/items'],
    ['GET', `/items/${randomUUID()}`],
    ['PATCH', `/items/${randomUUID()}`],
    ['DELETE', `/items/${randomUUID()}`],
  ])('%s %s returns 401 without a token', async (method, path) => {
    const res =
      await request(app)[method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete'](path);

    expect(res.status).toBe(401);
  });
});

describe('POST /items', () => {
  it('creates an item for the caller and returns it with 201', async () => {
    const res = await createItem(alice);

    expect(res.status).toBe(201);
    expect(Object.keys(res.body).sort()).toEqual(ITEM_KEYS);
    expect(res.body).toMatchObject({ title: 'Shopping', content: 'Milk, eggs' });
    expect(res.body.uuid).toMatch(UUID);
    expect(res.body.updatedAt).toBe(res.body.createdAt);
    expect(await prisma.item.findMany({ select: { uuid: true, authorId: true } })).toEqual([
      { uuid: res.body.uuid, authorId: alice.id },
    ]);
  });
});

describe('GET /items', () => {
  it('returns an empty list for a user without items', async () => {
    const res = await listItems(alice);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns only the caller’s items, newest first, without internal ids', async () => {
    await seedItem(alice, { title: 'Older', createdAt: LONG_AGO });
    await seedItem(alice, { title: 'Newer' });
    await seedItem(bob, { title: 'Bob’s' });

    const res = await listItems(alice);

    expect(res.body.map((i: { title: string }) => i.title)).toEqual(['Newer', 'Older']);
    expect(Object.keys(res.body[0]).sort()).toEqual(ITEM_KEYS);
  });
});

describe('GET /items/{itemUuid}', () => {
  it('returns the caller’s item', async () => {
    const item = await seedItem(alice, { title: 'Mine', content: 'Content' });

    const res = await getItem(alice, item.uuid);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      uuid: item.uuid,
      title: 'Mine',
      content: 'Content',
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    });
  });

  it('accepts the uuid in either case', async () => {
    const item = await seedItem(alice);

    const res = await getItem(alice, item.uuid.toUpperCase());

    expect(res.status).toBe(200);
    expect(res.body.uuid).toBe(item.uuid);
  });

  it('answers someone else’s item and a missing one with the same 403', async () => {
    const bobs = await seedItem(bob);

    const foreign = await getItem(alice, bobs.uuid);
    const missing = await getItem(alice, randomUUID());

    expect(foreign.status).toBe(403);
    expect(foreign.body).toEqual(NO_ACCESS);
    expect(missing.status).toBe(403);
    expect(missing.body).toEqual(NO_ACCESS);
  });
});

describe('PATCH /items/{itemUuid}', () => {
  it('changes only the given fields and updatedAt', async () => {
    const item = await seedItem(alice, {
      title: 'Before',
      content: 'Old content',
      createdAt: LONG_AGO,
      updatedAt: LONG_AGO,
    });

    const res = await patchItem(alice, item.uuid, { title: 'After' });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      uuid: item.uuid,
      title: 'After',
      content: 'Old content',
      createdAt: LONG_AGO.toISOString(),
    });
    expect(Date.parse(res.body.updatedAt)).toBeGreaterThan(LONG_AGO.getTime());
    expect((await getItem(alice, item.uuid)).body).toEqual(res.body);
  });

  it('changes nothing for a body without changes, not even updatedAt', async () => {
    const item = await seedItem(alice, { updatedAt: LONG_AGO });
    const before = await snapshotDb();

    const res = await patchItem(alice, item.uuid, {});

    expect(res.status).toBe(200);
    expect(res.body.updatedAt).toBe(LONG_AGO.toISOString());
    expect(await snapshotDb()).toEqual(before);
  });

  it('answers someone else’s item and a missing one with the same 403, changing nothing', async () => {
    const bobs = await seedItem(bob);
    const before = await snapshotDb();

    const foreign = await patchItem(alice, bobs.uuid, { title: 'Taken over' });
    const missing = await patchItem(alice, randomUUID(), { title: 'Taken over' });

    expect([foreign.status, missing.status]).toEqual([403, 403]);
    expect(foreign.body).toEqual(NO_ACCESS);
    expect(missing.body).toEqual(NO_ACCESS);
    expect(await snapshotDb()).toEqual(before);
  });

  it('never fails with a 500 when the item is deleted at the same time', async () => {
    const item = await seedItem(alice);

    const [patched, deleted] = await Promise.all([
      patchItem(alice, item.uuid, { title: 'Edited' }),
      deleteItem(alice, item.uuid),
    ]);

    expect(deleted.status).toBe(204);
    expect([200, 403]).toContain(patched.status);
    expect(await prisma.item.count()).toBe(0);
  });
});

describe('DELETE /items/{itemUuid}', () => {
  it('deletes the caller’s item and returns 204', async () => {
    const item = await seedItem(alice);
    const other = await seedItem(alice);

    const res = await deleteItem(alice, item.uuid);

    expect(res.status).toBe(204);
    expect((await getItem(alice, item.uuid)).status).toBe(403);
    expect((await prisma.item.findMany()).map((i) => i.uuid)).toEqual([other.uuid]);
  });

  it('answers someone else’s item and a missing one with the same 403, deleting nothing', async () => {
    const bobs = await seedItem(bob);
    const before = await snapshotDb();

    const foreign = await deleteItem(alice, bobs.uuid);
    const missing = await deleteItem(alice, randomUUID());

    expect([foreign.status, missing.status]).toEqual([403, 403]);
    expect(foreign.body).toEqual(NO_ACCESS);
    expect(missing.body).toEqual(NO_ACCESS);
    expect(await snapshotDb()).toEqual(before);
  });

  it('answers the second of two deletes at the same time with 403, not 500', async () => {
    const item = await seedItem(alice);

    const statuses = (
      await Promise.all([deleteItem(alice, item.uuid), deleteItem(alice, item.uuid)])
    ).map((res) => res.status);

    expect(statuses.sort()).toEqual([204, 403]);
  });
});
