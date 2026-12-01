import { prisma } from '../config/db';
import { UserCreateInput, UserGetPayload, UserSelect } from '../generated/prisma/models';
import { retryOnWriteConflict } from '../utils/retryOnWriteConflict';

/**
 * Allowlist of user fields that may be returned to API clients.
 * New columns stay private until they are explicitly added here.
 */
export const publicUserSelect = {
  uuid: true,
  username: true,
  email: true,
  displayName: true,
  role: true,
  createdAt: true,
} satisfies UserSelect;

export type PublicUser = UserGetPayload<{ select: typeof publicUserSelect }>;

/**
 * Allowlist of user fields that any signed-in user may see of others, for example
 * to pick an assignee. Leaves out the email address and the role.
 */
export const userSummarySelect = {
  uuid: true,
  username: true,
  displayName: true,
} satisfies UserSelect;

export type UserSummaryRow = UserGetPayload<{ select: typeof userSummarySelect }>;

export type UserSearch = {
  /** Left out of the results: the user who searches. */
  excludeId: number;
  /** A substring of the username or the display name. Case-insensitive under the table's collation. */
  search?: string;
  limit: number;
  offset: number;
};

export type UserCredentials = { id: number; password: string };

export class UserRepository {
  async findById(id: number): Promise<PublicUser | null> {
    return prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  /** Users other than `excludeId`, optionally filtered by `search`, ordered by username. */
  async searchUsers({ excludeId, search, limit, offset }: UserSearch): Promise<UserSummaryRow[]> {
    return prisma.user.findMany({
      where: {
        id: { not: excludeId },
        ...(search && {
          OR: [{ username: { contains: search } }, { displayName: { contains: search } }],
        }),
      },
      orderBy: { username: 'asc' },
      take: limit,
      skip: offset,
      select: userSummarySelect,
    });
  }

  async createUser(data: UserCreateInput): Promise<PublicUser> {
    return prisma.user.create({
      data,
      select: publicUserSelect,
    });
  }

  async existsByUsername(username: string): Promise<boolean> {
    const user = await prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    return user !== null;
  }

  /** Resolves a public uuid to the internal id used for relations. */
  async findIdByUuid(uuid: string): Promise<number | null> {
    const user = await prisma.user.findUnique({
      where: { uuid },
      select: { id: true },
    });
    return user?.id ?? null;
  }

  /**
   * For credential checks only (login). The result contains the password hash
   * and must never be returned to a client.
   */
  async findCredentialsByUsername(username: string): Promise<UserCredentials | null> {
    return prisma.user.findUnique({
      where: { username },
      select: { id: true, password: true },
    });
  }

  /**
   * For re-checking the password of a signed-in user. The result contains the
   * password hash and must never be returned to a client.
   */
  async findCredentialsById(id: number): Promise<UserCredentials | null> {
    return prisma.user.findUnique({
      where: { id },
      select: { id: true, password: true },
    });
  }

  /**
   * Deletes a user in one transaction, with:
   * - the memos they wrote; the foreign keys cascade to all assignments and tag links on them,
   * - the assignments they made to other users' memos, and their own assignments to them,
   * - their refresh tokens, through the foreign key's cascade.
   * Tags stay, as other memos may use them. Returns false if the user was already gone.
   *
   * When an author and a user assigned to one of their memos are deleted at the same time,
   * both transactions lock the same assignments, and the database can roll one of them back
   * as a deadlock (Prisma's P2034). That one is then run again.
   *
   * The assignments are deleted by userId and by assignedById separately, so each delete
   * uses its index and locks only this user's rows. One delete with an OR of both scans
   * the whole table, locking every assignment, and deletions of unrelated users deadlock.
   */
  async deleteUserWithContent(id: number): Promise<boolean> {
    const [, , , { count }] = await retryOnWriteConflict(() =>
      prisma.$transaction([
        prisma.memo.deleteMany({ where: { authorId: id } }),
        prisma.memoOnUser.deleteMany({ where: { userId: id } }),
        prisma.memoOnUser.deleteMany({ where: { assignedById: id } }),
        // deleteMany doesn't throw when a concurrent request already deleted the user.
        prisma.user.deleteMany({ where: { id } }),
      ]),
    );
    return count === 1;
  }
}

export const userRepository = new UserRepository();
