import { prisma } from '../config/db';
import { Role } from '../generated/prisma/enums';
import { userSummarySelect } from './user.repository';
import { retryOnWriteConflict } from '../utils/retryOnWriteConflict';
import {
  MemoGetPayload,
  MemoOnUserGetPayload,
  MemoOnUserSelect,
  MemoOnUserWhereInput,
  MemoSelect,
} from '../generated/prisma/models';

/**
 * Allowlists of memo fields that may be returned to API clients. Related users
 * and memos are identified by their uuid only; numeric ids stay internal.
 */
export const publicMemoSelect = {
  uuid: true,
  title: true,
  content: true,
  createdAt: true,
  updatedAt: true,
  version: true,
  author: { select: { uuid: true, username: true, displayName: true } },
  tags: { select: { tag: { select: { name: true } } } },
} satisfies MemoSelect;

export const publicMemoOnUserSelect = {
  role: true,
  assignedAt: true,
  memo: { select: { uuid: true } },
  user: { select: { uuid: true } },
  assignedBy: { select: { uuid: true } },
} satisfies MemoOnUserSelect;

export const publicMemoOnUserWithMemoSelect = {
  ...publicMemoOnUserSelect,
  memo: { select: publicMemoSelect },
} satisfies MemoOnUserSelect;

/** A memo's assignee and who assigned them, with only what other users may see of them. */
export const publicMemoAssignmentSelect = {
  role: true,
  assignedAt: true,
  user: { select: userSummarySelect },
  assignedBy: { select: userSummarySelect },
} satisfies MemoOnUserSelect;

export type PublicMemo = MemoGetPayload<{ select: typeof publicMemoSelect }>;
export type PublicMemoOnUser = MemoOnUserGetPayload<{ select: typeof publicMemoOnUserSelect }>;
export type PublicMemoOnUserWithMemo = MemoOnUserGetPayload<{
  select: typeof publicMemoOnUserWithMemoSelect;
}>;
export type PublicMemoAssignment = MemoOnUserGetPayload<{
  select: typeof publicMemoAssignmentSelect;
}>;

/** A memo's internal id, its author's id and the given user's role on it, if they have one. */
export type MemoAccess = { id: number; authorId: number; users: { role: Role }[] };

/** An assignment as permission checks need it, with internal ids. */
export type AssignmentAccess = { userId: number; assignedById: number; role: Role };

/** Fields of a memo to change. Undefined ones are left as they are. */
export type MemoChanges = { title?: string; content?: string; tagNames?: string[] };

/**
 * Restricts a memo list to memos carrying the given tags: `all` of them, or `any`
 * one of them. Tag names must already be normalized.
 */
export type TagFilter = { tags: string[]; match: 'all' | 'any' };

/** A tag on the user's memos, with how many of them carry it. */
export type UserTagCount = { name: string; _count: { memos: number } };

/**
 * Creates the tags that don't exist yet, with `client` (a transaction's, or the default).
 *
 * INSERT IGNORE skips tags that exist already, but concurrent inserts of the same new names
 * can still deadlock: each statement that finds a name taken holds a shared lock on it, and
 * then waits to insert the next name into a gap another one has locked. MariaDB rolls one of
 * them back (P2034). On its own, that statement is simply run again; in a transaction, the
 * caller retries the whole transaction instead. Inserting the names sorted makes every
 * statement take its locks in the same order, which keeps such deadlocks rare.
 */
const ensureTags = async (names: string[], client?: Pick<typeof prisma, 'tag'>) => {
  if (names.length === 0) return;
  const data = [...names].sort().map((name) => ({ name }));
  if (client) {
    await client.tag.createMany({ data, skipDuplicates: true });
  } else {
    await retryOnWriteConflict(() => prisma.tag.createMany({ data, skipDuplicates: true }));
  }
};

/** Nested writes linking a memo to existing tags. */
const connectTags = (names: string[]) => names.map((name) => ({ tag: { connect: { name } } }));

const tagWhere = (filter?: TagFilter): MemoOnUserWhereInput => {
  if (!filter || filter.tags.length === 0) return {};
  if (filter.match === 'any') {
    return { memo: { tags: { some: { tag: { name: { in: filter.tags } } } } } };
  }
  return { memo: { AND: filter.tags.map((name) => ({ tags: { some: { tag: { name } } } })) } };
};

export class MemoRepository {
  async listUserMemos(userId: number, filter?: TagFilter): Promise<PublicMemoOnUserWithMemo[]> {
    return prisma.memoOnUser.findMany({
      where: { userId, ...tagWhere(filter) },
      select: publicMemoOnUserWithMemoSelect,
    });
  }

  /** Tags on memos the user is assigned to, counting only those memos. */
  async listUserTags(userId: number): Promise<UserTagCount[]> {
    const onUsersMemos = { memo: { users: { some: { userId } } } };
    return prisma.tag.findMany({
      where: { memos: { some: onUsersMemos } },
      select: { name: true, _count: { select: { memos: { where: onUsersMemos } } } },
    });
  }

  /** For permission checks only. The result contains the memo's internal id. */
  async findMemoAccess(memoUuid: string, userId: number): Promise<MemoAccess | null> {
    return prisma.memo.findUnique({
      where: { uuid: memoUuid },
      select: {
        id: true,
        authorId: true,
        users: {
          where: { userId },
          select: { role: true },
        },
      },
    });
  }

  /** Everyone the memo is assigned to, in no particular order. */
  async listMemoAssignments(memoId: number): Promise<PublicMemoAssignment[]> {
    return prisma.memoOnUser.findMany({
      where: { memoId },
      select: publicMemoAssignmentSelect,
    });
  }

  /**
   * For permission checks only: the assignment of the user with this uuid to the memo,
   * or null if they are not assigned. The result contains internal ids. The uuid may be
   * in either case; the users table compares bytes and stores uuids lowercased.
   */
  async findAssignment(memoId: number, userUuid: string): Promise<AssignmentAccess | null> {
    return prisma.memoOnUser.findFirst({
      where: { memoId, user: { uuid: userUuid.toLowerCase() } },
      select: { userId: true, assignedById: true, role: true },
    });
  }

  /**
   * Removes the user's assignment to the memo and returns how many were removed, 0 or 1.
   * deleteMany doesn't throw when the row is already gone, e.g. after a concurrent removal.
   */
  async removeAssignment(memoId: number, userId: number): Promise<number> {
    const { count } = await prisma.memoOnUser.deleteMany({ where: { memoId, userId } });
    return count;
  }

  /** The user's assignment to the memo, with the memo, or null if they are not assigned. */
  async findUserMemo(memoUuid: string, userId: number): Promise<PublicMemoOnUserWithMemo | null> {
    return prisma.memoOnUser.findFirst({
      where: { userId, memo: { uuid: memoUuid } },
      select: publicMemoOnUserWithMemoSelect,
    });
  }

  /** `tagNames` must already be normalized. */
  async createMemo(
    title: string,
    content: string,
    createdById: number,
    tagNames: string[] = [],
  ): Promise<PublicMemo> {
    await ensureTags(tagNames);
    return prisma.memo.create({
      data: {
        title,
        content,
        authorId: createdById,
        users: {
          create: {
            userId: createdById,
            assignedById: createdById,
            role: Role.ADMIN,
          },
        },
        tags: { create: connectTags(tagNames) },
      },
      select: publicMemoSelect,
    });
  }

  /**
   * Changes a memo's title and content and raises its version (Prisma sets `updatedAt`).
   * Given `tagNames` replace all of its tags, and must already be normalized.
   *
   * With `expectedVersion`, the memo is only changed while it still has that version, and
   * null is returned otherwise: the caller's edit was based on a memo that changed since.
   * Null is also returned when the memo was deleted meanwhile. The version is checked by
   * the conditional updateMany itself, not read first: it locks the row, so of two edits
   * of the same version, the second waits, then finds the version raised and changes
   * nothing. New tags are created and the memo's tags replaced in the same transaction,
   * after that check, so a refused edit leaves no trace. With no
   * changes at all, the memo is only read, so its version stays and other editors' saves
   * aren't refused for nothing.
   */
  async updateMemo(
    memoId: number,
    { title, content, tagNames }: MemoChanges,
    expectedVersion?: number,
  ): Promise<PublicMemo | null> {
    const version = expectedVersion === undefined ? {} : { version: expectedVersion };
    if (title === undefined && content === undefined && tagNames === undefined) {
      return prisma.memo.findFirst({ where: { id: memoId, ...version }, select: publicMemoSelect });
    }
    return retryOnWriteConflict(() =>
      prisma.$transaction(async (tx) => {
        const { count } = await tx.memo.updateMany({
          where: { id: memoId, ...version },
          data: { title, content, version: { increment: 1 } },
        });
        if (count === 0) return null;
        if (tagNames) {
          await ensureTags(tagNames, tx);
          await tx.memo.update({
            where: { id: memoId },
            data: { tags: { deleteMany: {}, create: connectTags(tagNames) } },
            select: { id: true },
          });
        }
        return tx.memo.findUniqueOrThrow({ where: { id: memoId }, select: publicMemoSelect });
      }),
    );
  }

  /**
   * Deletes a memo. The foreign keys cascade to its assignments and tag links; the
   * tags themselves stay, as other memos may use them.
   */
  async deleteMemo(memoId: number): Promise<void> {
    await prisma.memo.delete({ where: { id: memoId }, select: { id: true } });
  }

  async assignMemoToUser(
    memoId: number,
    userId: number,
    assignedById: number,
    role: Role,
  ): Promise<PublicMemoOnUser> {
    return prisma.memoOnUser.create({
      data: {
        memoId,
        userId,
        assignedById,
        role,
      },
      select: publicMemoOnUserSelect,
    });
  }
}

export const memoRepository = new MemoRepository();
