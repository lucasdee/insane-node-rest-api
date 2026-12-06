import { describe, it, expect, beforeEach } from 'vitest';
import type { User } from '../../generated/prisma/client';
import { itemRepository } from '../../repositories/item.repository';
import { prisma, seedItem, seedUser } from '../helpers/test-db';

const PUBLIC_ITEM_KEYS = ['content', 'createdAt', 'title', 'updatedAt', 'uuid'];
const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';
const LONG_AGO = new Date('2026-01-01T00:00:00.000Z');

let alice: User;
let bob: User;

beforeEach(async () => {
  alice = await seedUser({ username: 'alice' });
  bob = await seedUser({ username: 'bob' });
});

describe('ItemRepository', () => {
  describe('create', () => {
    it('stores the item for its author and returns only public fields', async () => {
      const item = await itemRepository.create(alice.id, 'Title', 'Content');

      expect(Object.keys(item).sort()).toEqual(PUBLIC_ITEM_KEYS);
      expect(item).toMatchObject({ title: 'Title', content: 'Content' });
      expect(item.updatedAt).toEqual(item.createdAt);
      expect(await prisma.item.findMany({ select: { uuid: true, authorId: true } })).toEqual([
        { uuid: item.uuid, authorId: alice.id },
      ]);
    });

    it('rejects an author that does not exist', async () => {
      await expect(
        itemRepository.create(alice.id + 1000, 'Title', 'Content'),
      ).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  it('listByAuthor returns only the author’s items, newest first, with public fields', async () => {
    const older = await seedItem(alice, { createdAt: LONG_AGO });
    const newer = await seedItem(alice);
    await seedItem(bob);

    const items = await itemRepository.listByAuthor(alice.id);

    expect(items.map((i) => i.uuid)).toEqual([newer.uuid, older.uuid]);
    expect(items.map((i) => Object.keys(i).sort())).toEqual([PUBLIC_ITEM_KEYS, PUBLIC_ITEM_KEYS]);
  });

  describe('findOwned', () => {
    it('finds the author’s item by uuid in either case', async () => {
      const item = await seedItem(alice);

      expect(await itemRepository.findOwned(item.uuid.toUpperCase(), alice.id)).toEqual({
        uuid: item.uuid,
        title: item.title,
        content: item.content,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      });
    });

    it('returns null for someone else’s item and for a missing one', async () => {
      const bobs = await seedItem(bob);

      expect(await itemRepository.findOwned(bobs.uuid, alice.id)).toBeNull();
      expect(await itemRepository.findOwned(UNKNOWN_UUID, alice.id)).toBeNull();
    });
  });

  describe('updateOwned', () => {
    it('changes only the given fields and raises updatedAt, by uuid in either case', async () => {
      const item = await seedItem(alice, { content: 'Kept', updatedAt: LONG_AGO });

      const updated = await itemRepository.updateOwned(item.uuid.toUpperCase(), alice.id, {
        title: 'New',
      });

      expect(updated).toMatchObject({ uuid: item.uuid, title: 'New', content: 'Kept' });
      expect(updated!.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
    });

    it('only reads the item when there is nothing to change', async () => {
      const item = await seedItem(alice, { updatedAt: LONG_AGO });

      const read = await itemRepository.updateOwned(item.uuid, alice.id, {});

      expect(read).toMatchObject({ uuid: item.uuid, title: item.title, updatedAt: LONG_AGO });
    });

    it.each([
      ['with changes', { title: 'Taken over' }],
      ['without changes', {}],
    ])('returns null %s for someone else’s item and changes nothing', async (_label, changes) => {
      const bobs = await seedItem(bob);

      expect(await itemRepository.updateOwned(bobs.uuid, alice.id, changes)).toBeNull();
      expect(await prisma.item.findUnique({ where: { id: bobs.id } })).toEqual(bobs);
    });

    it('returns null for a missing item, such as one deleted meanwhile', async () => {
      const item = await seedItem(alice);
      await prisma.item.delete({ where: { id: item.id } });

      expect(await itemRepository.updateOwned(item.uuid, alice.id, { title: 'New' })).toBeNull();
      expect(await itemRepository.updateOwned(UNKNOWN_UUID, alice.id, { title: 'New' })).toBeNull();
    });
  });

  describe('deleteOwned', () => {
    it('deletes only the author’s item and reports whether it did', async () => {
      const item = await seedItem(alice);
      const bobs = await seedItem(bob);

      expect(await itemRepository.deleteOwned(bobs.uuid, alice.id)).toBe(false);
      expect(await itemRepository.deleteOwned(UNKNOWN_UUID, alice.id)).toBe(false);
      expect(await itemRepository.deleteOwned(item.uuid.toUpperCase(), alice.id)).toBe(true);
      expect(await itemRepository.deleteOwned(item.uuid, alice.id)).toBe(false);
      expect((await prisma.item.findMany()).map((i) => i.id)).toEqual([bobs.id]);
    });
  });
});
