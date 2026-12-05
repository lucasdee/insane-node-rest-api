import { prisma } from '../config/db';
import { Prisma } from '../generated/prisma/client';
import { UserCreateInput, UserGetPayload, UserSelect } from '../generated/prisma/models';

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
 * to pick one to share something with. Leaves out the email address and the role.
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
  /** A substring of the username or the display name, ignoring case. */
  search?: string;
  limit: number;
  offset: number;
};

export type UserCredentials = { id: number; password: string };

/** A LIKE pattern matching values that contain `text`, with its wildcards escaped. */
const likeContaining = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

export class UserRepository {
  async findById(id: number): Promise<PublicUser | null> {
    return prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
  }

  /**
   * Users other than `excludeId`, optionally filtered by `search`, ordered by username.
   *
   * The users table compares bytes (utf8mb4_bin), so usernames are case-sensitive, but
   * searching and ordering name utf8mb4_unicode_ci to ignore case and accents. Prisma can't
   * override a column's collation, hence the raw query; it returns the same fields as
   * `userSummarySelect`.
   */
  async searchUsers({ excludeId, search, limit, offset }: UserSearch): Promise<UserSummaryRow[]> {
    const matches = search
      ? Prisma.sql`AND (username COLLATE utf8mb4_unicode_ci LIKE ${likeContaining(search)}
          OR displayName COLLATE utf8mb4_unicode_ci LIKE ${likeContaining(search)})`
      : Prisma.empty;
    return prisma.$queryRaw<UserSummaryRow[]>`
      SELECT uuid, username, displayName
      FROM users
      WHERE id <> ${excludeId} ${matches}
      ORDER BY username COLLATE utf8mb4_unicode_ci, username
      LIMIT ${limit} OFFSET ${offset}`;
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
   * Deletes a user. The foreign keys cascade to their items and refresh tokens, in the same
   * statement. Returns false if the user was already gone: deleteMany doesn't throw when a
   * concurrent request deleted them first, as delete would.
   */
  async deleteUserWithContent(id: number): Promise<boolean> {
    const { count } = await prisma.user.deleteMany({ where: { id } });
    return count === 1;
  }
}

export const userRepository = new UserRepository();
