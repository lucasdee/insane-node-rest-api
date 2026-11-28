import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '../../generated/prisma/client';
import {
  publicUserSelect,
  userRepository,
  userSummarySelect,
} from '../../repositories/user.repository';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    user: { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    memo: { deleteMany: vi.fn() },
    memoOnUser: { deleteMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('../../config/db', () => ({ prisma }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('publicUserSelect', () => {
  it('selects only fields that are safe to return to clients', () => {
    expect(Object.keys(publicUserSelect).sort()).toEqual([
      'createdAt',
      'displayName',
      'email',
      'role',
      'username',
      'uuid',
    ]);
  });
});

describe('userSummarySelect', () => {
  it('selects only fields that any signed-in user may see of others', () => {
    expect(Object.keys(userSummarySelect).sort()).toEqual(['displayName', 'username', 'uuid']);
  });
});

describe('UserRepository', () => {
  it('searchUsers excludes the caller, matches username or display name, and pages', async () => {
    const found = [{ uuid: 'u-2' }];
    prisma.user.findMany.mockResolvedValue(found);

    expect(
      await userRepository.searchUsers({ excludeId: 1, search: 'ali', limit: 5, offset: 10 }),
    ).toBe(found);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: {
        id: { not: 1 },
        OR: [{ username: { contains: 'ali' } }, { displayName: { contains: 'ali' } }],
      },
      orderBy: { username: 'asc' },
      take: 5,
      skip: 10,
      select: userSummarySelect,
    });
  });

  it('searchUsers without a search only excludes the caller', async () => {
    prisma.user.findMany.mockResolvedValue([]);

    await userRepository.searchUsers({ excludeId: 1, limit: 20, offset: 0 });

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: { not: 1 } } }),
    );
  });

  it('findById selects only public fields', async () => {
    const user = { uuid: 'u-1' };
    prisma.user.findUnique.mockResolvedValue(user);

    expect(await userRepository.findById(1)).toBe(user);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      select: publicUserSelect,
    });
  });

  it('createUser returns only public fields', async () => {
    const data = { username: 'alice', password: 'hash', email: 'a@example.com' };
    prisma.user.create.mockResolvedValue({ uuid: 'u-1' });

    await userRepository.createUser(data);

    expect(prisma.user.create).toHaveBeenCalledWith({ data, select: publicUserSelect });
  });

  it.each([
    [{ id: 1 }, true],
    [null, false],
  ])('existsByUsername returns %s → %s', async (row, expected) => {
    prisma.user.findUnique.mockResolvedValue(row);

    expect(await userRepository.existsByUsername('alice')).toBe(expected);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'alice' },
      select: { id: true },
    });
  });

  it.each([
    [{ id: 7 }, 7],
    [null, null],
  ])('findIdByUuid returns %s → %s', async (row, expected) => {
    prisma.user.findUnique.mockResolvedValue(row);

    expect(await userRepository.findIdByUuid('u-7')).toBe(expected);
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { uuid: 'u-7' },
      select: { id: true },
    });
  });

  it('findCredentialsByUsername selects only id and password', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1, password: 'hash' });

    expect(await userRepository.findCredentialsByUsername('alice')).toEqual({
      id: 1,
      password: 'hash',
    });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { username: 'alice' },
      select: { id: true, password: true },
    });
  });

  it('findCredentialsById selects only id and password', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 1, password: 'hash' });

    expect(await userRepository.findCredentialsById(1)).toEqual({ id: 1, password: 'hash' });
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: 1 },
      select: { id: true, password: true },
    });
  });

  describe('deleteUserWithContent', () => {
    beforeEach(() => {
      // Stand-ins for the queries, so the transaction's order can be checked.
      prisma.memo.deleteMany.mockReturnValue('memos');
      prisma.memoOnUser.deleteMany.mockReturnValue('assignments');
      prisma.user.deleteMany.mockReturnValue('user');
    });

    it("deletes the user's memos, then their assignments, then the user, in one transaction", async () => {
      prisma.$transaction.mockResolvedValue([{ count: 2 }, { count: 3 }, { count: 1 }]);

      expect(await userRepository.deleteUserWithContent(7)).toBe(true);
      expect(prisma.$transaction).toHaveBeenCalledWith(['memos', 'assignments', 'user']);
      expect(prisma.memo.deleteMany).toHaveBeenCalledWith({ where: { authorId: 7 } });
      expect(prisma.memoOnUser.deleteMany).toHaveBeenCalledWith({
        where: { OR: [{ userId: 7 }, { assignedById: 7 }] },
      });
      expect(prisma.user.deleteMany).toHaveBeenCalledWith({ where: { id: 7 } });
    });

    it('returns false when the user was already gone', async () => {
      prisma.$transaction.mockResolvedValue([{ count: 0 }, { count: 0 }, { count: 0 }]);

      expect(await userRepository.deleteUserWithContent(7)).toBe(false);
    });

    it('runs the transaction again, with new queries, after a deadlock', async () => {
      prisma.$transaction
        .mockRejectedValueOnce(
          new Prisma.PrismaClientKnownRequestError('Transaction failed due to a deadlock', {
            code: 'P2034',
            clientVersion: 'test',
          }),
        )
        .mockResolvedValue([{ count: 0 }, { count: 1 }, { count: 1 }]);

      expect(await userRepository.deleteUserWithContent(7)).toBe(true);
      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(prisma.user.deleteMany).toHaveBeenCalledTimes(2);
    });

    it('does not run the transaction again after other errors', async () => {
      const error = new Error('Connection lost');
      prisma.$transaction.mockRejectedValue(error);

      await expect(userRepository.deleteUserWithContent(7)).rejects.toBe(error);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });
});
