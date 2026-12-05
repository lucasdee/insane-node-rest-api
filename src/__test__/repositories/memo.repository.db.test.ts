import { describe, it, expect, beforeEach } from 'vitest';
import type { User } from '../../generated/prisma/client';
import { memoRepository, type PublicMemo } from '../../repositories/memo.repository';
import { memoIdOf, prisma, seedUser } from '../helpers/test-db';

const PUBLIC_MEMO_KEYS = [
  'author',
  'content',
  'createdAt',
  'tags',
  'title',
  'updatedAt',
  'uuid',
  'version',
];
const UNKNOWN_UUID = '00000000-0000-4000-8000-000000000000';

let alice: User;
let bob: User;
let carol: User;

/** The tag names of a public memo, sorted. */
const tagNames = (memo: Pick<PublicMemo, 'tags'>) => memo.tags.map((t) => t.tag.name).sort();

/** Creates a memo as `author` and returns its internal id. */
const memoBy = async (author: User, title = 'Memo', tags: string[] = []) =>
  (await memoIdOf((await memoRepository.createMemo(title, 'Content', author.id, tags)).uuid))!;

/** The titles of the user's memos matching the tag filter, sorted. */
const titles = async (user: User, tags: string[], match: 'all' | 'any') =>
  (await memoRepository.listUserMemos(user.id, { tags, match })).map((l) => l.memo.title).sort();

beforeEach(async () => {
  alice = await seedUser({ username: 'alice', displayName: 'Alice' });
  bob = await seedUser({ username: 'bob' });
  carol = await seedUser({ username: 'carol' });
});

describe('MemoRepository', () => {
  describe('createMemo', () => {
    it('returns only public fields, and makes the author an ADMIN of the memo', async () => {
      const memo = await memoRepository.createMemo('Title', 'Content', alice.id);

      expect(Object.keys(memo).sort()).toEqual(PUBLIC_MEMO_KEYS);
      expect(memo).toMatchObject({
        title: 'Title',
        content: 'Content',
        author: { uuid: alice.uuid, username: 'alice', displayName: 'Alice' },
        tags: [],
      });
      expect(await prisma.memoOnUser.findMany()).toEqual([
        expect.objectContaining({ userId: alice.id, assignedById: alice.id, role: 'ADMIN' }),
      ]);
    });

    it('creates missing tags and reuses existing ones', async () => {
      await memoRepository.createMemo('First', 'Content', alice.id, ['home']);

      const memo = await memoRepository.createMemo('Second', 'Content', bob.id, ['home', 'work']);

      expect(tagNames(memo)).toEqual(['home', 'work']);
      expect((await prisma.tag.findMany()).map((t) => t.name).sort()).toEqual(['home', 'work']);
      expect(await prisma.memoOnTag.count()).toBe(3);
    });

    it('creates a new tag once when several memos with it are created at the same time', async () => {
      const memos = await Promise.all(
        [alice, bob, carol].map((user) =>
          memoRepository.createMemo('Memo', 'Content', user.id, ['shared', 'new']),
        ),
      );

      expect(memos.map(tagNames)).toEqual(Array(3).fill(['new', 'shared']));
      expect(await prisma.tag.count()).toBe(2);
    });

    it('rejects an author that does not exist', async () => {
      await expect(
        memoRepository.createMemo('Title', 'Content', carol.id + 1000),
      ).rejects.toMatchObject({ code: 'P2003' });
      expect(await prisma.memo.count()).toBe(0);
    });
  });

  describe('listUserMemos', () => {
    beforeEach(async () => {
      await memoBy(alice, 'Groceries', ['home', 'shopping']);
      await memoBy(alice, 'Chores', ['home']);
      await memoBy(alice, 'Report', ['work']);
      await memoBy(alice, 'Untagged');
      await memoBy(bob, 'Bob’s', ['home']);
    });

    it('returns the user’s assignments with their public memos', async () => {
      const memos = await memoRepository.listUserMemos(alice.id);

      expect(memos.map((l) => l.memo.title).sort()).toEqual([
        'Chores',
        'Groceries',
        'Report',
        'Untagged',
      ]);
      expect(memos[0]).toEqual({
        role: 'ADMIN',
        assignedAt: expect.any(Date),
        memo: expect.objectContaining({ uuid: expect.any(String) }),
        user: { uuid: alice.uuid },
        assignedBy: { uuid: alice.uuid },
      });
      expect(Object.keys(memos[0].memo).sort()).toEqual(PUBLIC_MEMO_KEYS);
    });

    it('does not filter by tag without tags', async () => {
      expect(await memoRepository.listUserMemos(alice.id, { tags: [], match: 'any' })).toHaveLength(
        4,
      );
    });

    it('with match=all requires every tag on the memo', async () => {
      expect(await titles(alice, ['home'], 'all')).toEqual(['Chores', 'Groceries']);
      expect(await titles(alice, ['home', 'shopping'], 'all')).toEqual(['Groceries']);
      expect(await titles(alice, ['home', 'work'], 'all')).toEqual([]);
    });

    it('with match=any requires at least one of the tags', async () => {
      expect(await titles(alice, ['shopping', 'work'], 'any')).toEqual(['Groceries', 'Report']);
      expect(await titles(alice, ['nothing'], 'any')).toEqual([]);
    });
  });

  it('listUserTags counts only the memos the user is assigned to', async () => {
    const shared = await memoBy(alice, 'Shared', ['home', 'work']);
    await memoBy(alice, 'Own', ['home']);
    await memoBy(bob, 'Bob’s', ['home', 'secret']);
    await memoRepository.assignMemoToUser(shared, bob.id, alice.id, 'USER');

    const sorted = async (user: User) =>
      (await memoRepository.listUserTags(user.id)).sort((a, b) => a.name.localeCompare(b.name));

    expect(await sorted(alice)).toEqual([
      { name: 'home', _count: { memos: 2 } },
      { name: 'work', _count: { memos: 1 } },
    ]);
    expect(await sorted(bob)).toEqual([
      { name: 'home', _count: { memos: 2 } },
      { name: 'secret', _count: { memos: 1 } },
      { name: 'work', _count: { memos: 1 } },
    ]);
    expect(await memoRepository.listUserTags(carol.id)).toEqual([]);
  });

  describe('findMemoAccess', () => {
    it('returns the memo’s id, its author and only the given user’s role', async () => {
      const memoId = await memoBy(alice);
      await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'MOD');
      const { uuid } = (await prisma.memo.findUnique({ where: { id: memoId } }))!;

      expect(await memoRepository.findMemoAccess(uuid, bob.id)).toEqual({
        id: memoId,
        authorId: alice.id,
        users: [{ role: 'MOD' }],
      });
      expect(await memoRepository.findMemoAccess(uuid, carol.id)).toEqual({
        id: memoId,
        authorId: alice.id,
        users: [],
      });
    });

    it('returns null for an unknown memo', async () => {
      expect(await memoRepository.findMemoAccess(UNKNOWN_UUID, alice.id)).toBeNull();
    });
  });

  describe('assignments', () => {
    let memoId: number;

    beforeEach(async () => {
      memoId = await memoBy(alice);
    });

    it('assignMemoToUser records the role and who assigned, and returns only uuids', async () => {
      const assignment = await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'MOD');

      expect(assignment).toEqual({
        role: 'MOD',
        assignedAt: expect.any(Date),
        memo: { uuid: expect.any(String) },
        user: { uuid: bob.uuid },
        assignedBy: { uuid: alice.uuid },
      });
    });

    it('assignMemoToUser rejects a user who is already assigned', async () => {
      await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'USER');

      await expect(
        memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'MOD'),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('assignMemoToUser rejects a user who does not exist', async () => {
      await expect(
        memoRepository.assignMemoToUser(memoId, carol.id + 1000, alice.id, 'USER'),
      ).rejects.toMatchObject({ code: 'P2003' });
    });

    it('listMemoAssignments returns every assignee with user summaries', async () => {
      await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'USER');
      await memoBy(carol);

      const assignments = await memoRepository.listMemoAssignments(memoId);

      expect(assignments.sort((a, b) => a.user.username.localeCompare(b.user.username))).toEqual([
        {
          role: 'ADMIN',
          assignedAt: expect.any(Date),
          user: { uuid: alice.uuid, username: 'alice', displayName: 'Alice' },
          assignedBy: { uuid: alice.uuid, username: 'alice', displayName: 'Alice' },
        },
        {
          role: 'USER',
          assignedAt: expect.any(Date),
          user: { uuid: bob.uuid, username: 'bob', displayName: null },
          assignedBy: { uuid: alice.uuid, username: 'alice', displayName: 'Alice' },
        },
      ]);
    });

    it('findAssignment finds the assignment by user uuid in either case, with internal ids, or null', async () => {
      await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'MOD');
      const assignment = { userId: bob.id, assignedById: alice.id, role: 'MOD' };

      expect(await memoRepository.findAssignment(memoId, bob.uuid)).toEqual(assignment);
      expect(await memoRepository.findAssignment(memoId, bob.uuid.toUpperCase())).toEqual(
        assignment,
      );
      expect(await memoRepository.findAssignment(memoId, carol.uuid)).toBeNull();
    });

    it('removeAssignment deletes only that user’s assignment and returns the count', async () => {
      await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'USER');

      expect(await memoRepository.removeAssignment(memoId, bob.id)).toBe(1);
      expect(await memoRepository.removeAssignment(memoId, bob.id)).toBe(0);
      expect(await prisma.memoOnUser.findMany({ select: { userId: true } })).toEqual([
        { userId: alice.id },
      ]);
    });

    it('findUserMemo returns the user’s assignment with the public memo, or null', async () => {
      const { uuid } = (await prisma.memo.findUnique({ where: { id: memoId } }))!;

      expect(await memoRepository.findUserMemo(uuid, alice.id)).toMatchObject({
        role: 'ADMIN',
        memo: { uuid, title: 'Memo' },
      });
      expect(await memoRepository.findUserMemo(uuid, bob.id)).toBeNull();
      expect(await memoRepository.findUserMemo(UNKNOWN_UUID, alice.id)).toBeNull();
    });
  });

  describe('updateMemo', () => {
    let memoId: number;

    beforeEach(async () => {
      memoId = await memoBy(alice, 'Memo', ['home', 'work']);
    });

    it('without tags changes only the given fields and keeps the tags', async () => {
      const memo = (await memoRepository.updateMemo(memoId, { title: 'New title' }))!;

      expect(memo).toMatchObject({ title: 'New title', content: 'Content', version: 2 });
      expect(tagNames(memo)).toEqual(['home', 'work']);
    });

    it('with tags replaces all of them, keeping the tags themselves', async () => {
      const memo = (await memoRepository.updateMemo(memoId, { tagNames: ['work', 'new'] }))!;

      expect(tagNames(memo)).toEqual(['new', 'work']);
      expect((await prisma.tag.findMany()).map((t) => t.name).sort()).toEqual([
        'home',
        'new',
        'work',
      ]);
    });

    it('with an empty tag list removes all tags', async () => {
      const memo = (await memoRepository.updateMemo(memoId, { tagNames: [] }))!;

      expect(memo.tags).toEqual([]);
      expect(await prisma.memoOnTag.count()).toBe(0);
    });

    it('replaces the tags in one transaction: a failed link keeps the old ones', async () => {
      // Not normalized, so linking `new` twice violates the primary key after the old
      // links were deleted. The rollback must bring those back.
      await expect(
        memoRepository.updateMemo(memoId, { title: 'Changed', tagNames: ['new', 'new'] }),
      ).rejects.toMatchObject({ code: 'P2002' });

      const memo = (await prisma.memo.findUnique({
        where: { id: memoId },
        select: { title: true, tags: { select: { tag: { select: { name: true } } } } },
      }))!;
      expect(memo.title).toBe('Memo');
      expect(tagNames(memo)).toEqual(['home', 'work']);
    });

    it('returns null for a memo that does not exist', async () => {
      expect(await memoRepository.updateMemo(memoId + 1000, { title: 'New title' })).toBeNull();
    });

    it('changes the memo only while it has the expected version', async () => {
      expect(await memoRepository.updateMemo(memoId, { title: 'Old' }, 2)).toBeNull();
      expect(await memoRepository.updateMemo(memoId, { title: 'Current' }, 1)).toMatchObject({
        title: 'Current',
        version: 2,
      });
    });

    it('creates no tags for an edit of another version', async () => {
      await memoRepository.updateMemo(memoId, { tagNames: ['new'] }, 2);

      expect((await prisma.tag.findMany()).map((t) => t.name).sort()).toEqual(['home', 'work']);
    });

    it('only reads the memo when there is nothing to change', async () => {
      expect(await memoRepository.updateMemo(memoId, {}, 1)).toMatchObject({ version: 1 });
      expect(await memoRepository.updateMemo(memoId, {}, 2)).toBeNull();
    });
  });

  describe('deleteMemo', () => {
    it('deletes the memo with its assignments and tag links, keeping the tags and other memos', async () => {
      const memoId = await memoBy(alice, 'Memo', ['home']);
      const other = await memoBy(alice, 'Other', ['home']);
      await memoRepository.assignMemoToUser(memoId, bob.id, alice.id, 'USER');

      expect(await memoRepository.deleteMemo(memoId)).toBeUndefined();

      expect((await prisma.memo.findMany()).map((m) => m.id)).toEqual([other]);
      expect(await prisma.memoOnUser.findMany({ where: { memoId } })).toEqual([]);
      expect(await prisma.memoOnTag.findMany({ where: { memoId } })).toEqual([]);
      expect((await prisma.tag.findMany()).map((t) => t.name)).toEqual(['home']);
    });

    it('rejects a memo that does not exist', async () => {
      await expect(memoRepository.deleteMemo(1)).rejects.toMatchObject({ code: 'P2025' });
    });
  });
});
