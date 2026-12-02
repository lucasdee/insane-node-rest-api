import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import type { User } from '../../generated/prisma/client';
import { memoRepository } from '../../repositories/memo.repository';
import { userRepository } from '../../repositories/user.repository';
import { prisma, seedRefreshToken, seedUser } from '../helpers/test-db';

const PUBLIC_USER_KEYS = ['createdAt', 'displayName', 'email', 'role', 'username', 'uuid'];

let alice: User;

afterEach(() => {
  // Also when a test fails before it restores its spy.
  vi.restoreAllMocks();
});

beforeEach(async () => {
  alice = await seedUser({
    username: 'alice',
    password: 'alice-hash',
    email: 'alice@example.com',
    displayName: 'Alice',
  });
});

describe('UserRepository', () => {
  describe('createUser', () => {
    it('stores the user and returns only public fields', async () => {
      const created = await userRepository.createUser({
        username: 'bob',
        password: 'bob-hash',
        email: 'bob@example.com',
      });

      expect(Object.keys(created).sort()).toEqual(PUBLIC_USER_KEYS);
      expect(created).toMatchObject({ username: 'bob', role: 'USER', displayName: null });
      expect(await userRepository.findCredentialsByUsername('bob')).toEqual({
        id: expect.any(Number),
        password: 'bob-hash',
      });
    });

    it.each([
      ['username', { username: 'alice', email: 'other@example.com' }],
      ['email', { username: 'other', email: 'alice@example.com' }],
    ])('rejects a taken %s', async (_label, data) => {
      await expect(userRepository.createUser({ ...data, password: 'hash' })).rejects.toMatchObject({
        code: 'P2002',
      });
    });

    it.each(['ALICE', 'Alice', 'ålice'])(
      'accepts %s next to alice: usernames are compared byte for byte',
      async (username) => {
        const created = await userRepository.createUser({
          username,
          password: 'hash',
          email: 'other@example.com',
        });

        expect(created.username).toBe(username);
        expect(await userRepository.findCredentialsByUsername(username)).toEqual({
          id: expect.any(Number),
          password: 'hash',
        });
        expect(await userRepository.findCredentialsByUsername('alice')).toEqual({
          id: alice.id,
          password: 'alice-hash',
        });
      },
    );
  });

  it('stores every text column of the users table as utf8mb4_bin', async () => {
    // Set for the whole table by the migration 20261202120000_users_table_binary, so that the
    // MODIFY Prisma generates for a changed column keeps it. See "Migrations" in the README.
    const columns = await prisma.$queryRaw<{ name: string; collation: string }[]>`
      SELECT COLUMN_NAME AS name, COLLATION_NAME AS collation
      FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLLATION_NAME IS NOT NULL
      ORDER BY COLUMN_NAME`;
    const [table] = await prisma.$queryRaw<{ collation: string }[]>`
      SELECT TABLE_COLLATION AS collation
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'`;

    expect(table.collation).toBe('utf8mb4_bin');
    expect(columns.map((c) => c.name)).toEqual(
      expect.arrayContaining(['displayName', 'email', 'username', 'uuid']),
    );
    expect(columns.filter((c) => c.collation !== 'utf8mb4_bin')).toEqual([]);
  });

  describe('findById', () => {
    it('returns only public fields', async () => {
      const found = await userRepository.findById(alice.id);

      expect(Object.keys(found!).sort()).toEqual(PUBLIC_USER_KEYS);
      expect(found).toMatchObject({ uuid: alice.uuid, username: 'alice', displayName: 'Alice' });
    });

    it('returns null for an unknown id', async () => {
      expect(await userRepository.findById(alice.id + 1000)).toBeNull();
    });
  });

  it.each([
    ['alice', true],
    ['ALICE', false],
    ['Alice', false],
    ['bob', false],
  ])('existsByUsername(%s) is %s', async (username, expected) => {
    expect(await userRepository.existsByUsername(username)).toBe(expected);
  });

  it('findIdByUuid resolves a uuid in either case to the internal id, or null', async () => {
    expect(await userRepository.findIdByUuid(alice.uuid)).toBe(alice.id);
    expect(await userRepository.findIdByUuid(alice.uuid.toUpperCase())).toBe(alice.id);
    expect(await userRepository.findIdByUuid('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('findCredentialsByUsername returns only the id and password hash, or null', async () => {
    expect(await userRepository.findCredentialsByUsername('alice')).toEqual({
      id: alice.id,
      password: 'alice-hash',
    });
    expect(await userRepository.findCredentialsByUsername('bob')).toBeNull();
  });

  it('findCredentialsById returns only the id and password hash, or null', async () => {
    expect(await userRepository.findCredentialsById(alice.id)).toEqual({
      id: alice.id,
      password: 'alice-hash',
    });
    expect(await userRepository.findCredentialsById(alice.id + 1000)).toBeNull();
  });

  describe('searchUsers', () => {
    const search = async (search?: string, limit = 20, offset = 0) =>
      (await userRepository.searchUsers({ excludeId: alice.id, search, limit, offset })).map(
        (u) => u.username,
      );

    beforeEach(async () => {
      await seedUser({ username: 'carol', displayName: 'Carol Smith' });
      await seedUser({ username: 'bob', displayName: null });
      await seedUser({ username: 'Dave', displayName: 'Ålice Ödegaard' });
    });

    it('returns user summaries of everyone but the caller, ordered by username ignoring case', async () => {
      const found = await userRepository.searchUsers({ excludeId: alice.id, limit: 20, offset: 0 });

      expect(found.map((u) => Object.keys(u).sort())).toEqual(
        Array(3).fill(['displayName', 'username', 'uuid']),
      );
      // Binary order would put Dave first.
      expect(found.map((u) => u.username)).toEqual(['bob', 'carol', 'Dave']);
    });

    it('matches the username or the display name, ignoring case and accents', async () => {
      expect(await search('SMITH')).toEqual(['carol']);
      expect(await search('ödegaard')).toEqual(['Dave']);
      expect(await search('BO')).toEqual(['bob']);
      // utf8mb4_unicode_ci compares Å like A, so the caller's own name finds Dave.
      expect(await search('alice')).toEqual(['Dave']);
    });

    it('pages with limit and offset', async () => {
      expect(await search(undefined, 2, 0)).toEqual(['bob', 'carol']);
      expect(await search(undefined, 2, 2)).toEqual(['Dave']);
    });

    it('finds and orders usernames that differ only in case, ignoring case', async () => {
      await seedUser({ username: 'CAROL' });
      await seedUser({ username: 'Carol' });

      // Equal ignoring case, they are ordered by their bytes: uppercase first.
      expect(await search('carol')).toEqual(['CAROL', 'Carol', 'carol']);
      expect(await search()).toEqual(['bob', 'CAROL', 'Carol', 'carol', 'Dave']);
    });

    it('matches LIKE wildcards in the search literally', async () => {
      await seedUser({ username: '100%_sure', displayName: 'back\\slash' });

      expect(await search('%')).toEqual(['100%_sure']);
      expect(await search('_')).toEqual(['100%_sure']);
      expect(await search('0%_')).toEqual(['100%_sure']);
      expect(await search('\\')).toEqual(['100%_sure']);
      expect(await search('a_e')).toEqual([]);
    });
  });

  describe('deleteUserWithContent', () => {
    it('deletes the user with their memos, assignments and tokens, leaving tags', async () => {
      const bob = await seedUser({ username: 'bob' });
      const own = await memoRepository.createMemo('Alice memo', 'Content', alice.id, ['home']);
      const bobs = await memoRepository.createMemo('Bob memo', 'Content', bob.id, ['work']);
      const bobsId = (await prisma.memo.findUnique({ where: { uuid: bobs.uuid } }))!.id;
      await memoRepository.assignMemoToUser(bobsId, alice.id, bob.id, 'ADMIN');
      await seedRefreshToken(alice);
      await seedRefreshToken(bob);

      expect(await userRepository.deleteUserWithContent(alice.id)).toBe(true);

      expect(await prisma.user.findMany({ select: { username: true } })).toEqual([
        { username: 'bob' },
      ]);
      expect(await prisma.memo.findUnique({ where: { uuid: own.uuid } })).toBeNull();
      expect(await prisma.memoOnUser.findMany({ where: { userId: alice.id } })).toEqual([]);
      expect(await prisma.refreshToken.findMany({ select: { userId: true } })).toEqual([
        { userId: bob.id },
      ]);
      expect((await prisma.tag.findMany()).map((t) => t.name).sort()).toEqual(['home', 'work']);
    });

    it('returns false when the user is already gone', async () => {
      expect(await userRepository.deleteUserWithContent(alice.id)).toBe(true);
      expect(await userRepository.deleteUserWithContent(alice.id)).toBe(false);
    });

    it('completes when users who share memos are deleted at the same time', async () => {
      // Each pair has written a memo and assigned it to the other. Deleting both users of a
      // pair at once makes the two transactions lock the same assignments in opposite order,
      // and MariaDB often rolls one back as a deadlock (P2034), which deleteUserWithContent
      // runs again. Often, not always: on a CI runner none of the pairs deadlocked once.
      // retryOnWriteConflict.db.test.ts forces a real deadlock to test the retry itself.
      const users: User[] = [];
      for (let i = 0; i < 5; i++) {
        const [author, assignee] = [await seedUser(), await seedUser()];
        for (const [from, to] of [
          [author, assignee],
          [assignee, author],
        ]) {
          const memo = await memoRepository.createMemo('Memo', 'Content', from.id);
          const memoId = (await prisma.memo.findUnique({ where: { uuid: memo.uuid } }))!.id;
          await memoRepository.assignMemoToUser(memoId, to.id, from.id, 'USER');
        }
        users.push(author, assignee);
      }

      const deleted = await Promise.all(
        users.map((user) => userRepository.deleteUserWithContent(user.id)),
      );

      expect(deleted).toEqual(users.map(() => true));
      expect(await prisma.memo.count()).toBe(0);
      expect(await prisma.memoOnUser.count()).toBe(0);
    });

    it('deletes unrelated users at the same time without deadlocks', async () => {
      // Each user has a memo, so each deletion removes assignments. When one delete
      // covered both assignment columns with an OR, it scanned and locked the whole table:
      // about one deletion in five deadlocked, and some failed even after the retries.
      const users = [alice];
      for (let i = 0; i < 19; i++) users.push(await seedUser());
      for (const user of users) await memoRepository.createMemo('Memo', 'Content', user.id);
      const transactions = vi.spyOn(prisma, '$transaction');

      const deleted = await Promise.all(
        users.map((user) => userRepository.deleteUserWithContent(user.id)),
      );
      const runs = transactions.mock.calls.length;
      expect(deleted).toEqual(users.map(() => true));
      // One transaction each: none was rolled back and run again.
      expect(runs).toBe(users.length);
      expect(await prisma.memoOnUser.count()).toBe(0);
    });
  });
});
