import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '../../generated/prisma/client';
import {
  publicUserSelect,
  userRepository,
  userSummarySelect,
} from '../../repositories/user.repository';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    user: { deleteMany: vi.fn() },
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

// The queries themselves run against a real database in user.repository.db.test.ts. A real
// database can't be made to deadlock on demand, so the retry is checked here with mocks.
describe('UserRepository.deleteUserWithContent retries', () => {
  beforeEach(() => {
    // Stand-ins for the queries, to check that every attempt builds new ones.
    prisma.memo.deleteMany.mockReturnValue('memos');
    prisma.memoOnUser.deleteMany.mockReturnValue('assignments');
    prisma.user.deleteMany.mockReturnValue('user');
  });

  it('runs the transaction again, with new queries, after a deadlock', async () => {
    prisma.$transaction
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Transaction failed due to a deadlock', {
          code: 'P2034',
          clientVersion: 'test',
        }),
      )
      .mockResolvedValue([{ count: 0 }, { count: 1 }, { count: 0 }, { count: 1 }]);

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
