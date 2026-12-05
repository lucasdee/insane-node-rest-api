import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Prisma } from '../../generated/prisma/client';
import {
  memoRepository,
  publicMemoAssignmentSelect,
  publicMemoOnUserSelect,
  publicMemoOnUserWithMemoSelect,
  publicMemoSelect,
} from '../../repositories/memo.repository';

// The queries run against a real database in memo.repository.db.test.ts. Here the client is
// mocked, to make a deadlock happen on cue.
const { prisma } = vi.hoisted(() => ({
  prisma: { tag: { createMany: vi.fn() }, memo: { create: vi.fn() } },
}));

vi.mock('../../config/db', () => ({ prisma }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe('public memo selects', () => {
  it('select only uuids for related records, never numeric ids', () => {
    expect(publicMemoSelect).toEqual({
      uuid: true,
      title: true,
      content: true,
      createdAt: true,
      updatedAt: true,
      version: true,
      author: { select: { uuid: true, username: true, displayName: true } },
      tags: { select: { tag: { select: { name: true } } } },
    });
    expect(publicMemoOnUserSelect).toEqual({
      role: true,
      assignedAt: true,
      memo: { select: { uuid: true } },
      user: { select: { uuid: true } },
      assignedBy: { select: { uuid: true } },
    });
    expect(publicMemoOnUserWithMemoSelect).toEqual({
      ...publicMemoOnUserSelect,
      memo: { select: publicMemoSelect },
    });
  });

  it('select only user summaries for a memo’s assignees, never emails or roles', () => {
    const summary = { select: { uuid: true, username: true, displayName: true } };
    expect(publicMemoAssignmentSelect).toEqual({
      role: true,
      assignedAt: true,
      user: summary,
      assignedBy: summary,
    });
  });
});

describe('MemoRepository.createMemo with new tags', () => {
  const deadlock = () =>
    new Prisma.PrismaClientKnownRequestError('Transaction failed due to a deadlock', {
      code: 'P2034',
      clientVersion: 'test',
    });

  beforeEach(() => {
    prisma.memo.create.mockResolvedValue('the memo');
  });

  it('inserts the tags sorted, and again when the insert deadlocked', async () => {
    prisma.tag.createMany.mockRejectedValueOnce(deadlock()).mockResolvedValue({ count: 2 });

    expect(await memoRepository.createMemo('Memo', 'Content', 1, ['shared', 'new'])).toBe(
      'the memo',
    );
    expect(prisma.tag.createMany).toHaveBeenCalledTimes(2);
    expect(prisma.tag.createMany).toHaveBeenLastCalledWith({
      data: [{ name: 'new' }, { name: 'shared' }],
      skipDuplicates: true,
    });
  });

  it('does not insert again after other errors', async () => {
    const error = new Error('Connection lost');
    prisma.tag.createMany.mockRejectedValue(error);

    await expect(memoRepository.createMemo('Memo', 'Content', 1, ['new'])).rejects.toBe(error);
    expect(prisma.tag.createMany).toHaveBeenCalledTimes(1);
    expect(prisma.memo.create).not.toHaveBeenCalled();
  });
});
