import { randomUUID } from 'crypto';
import { prisma } from '../../config/db';
import type { Prisma, RefreshToken, User } from '../../generated/prisma/client';

/**
 * Helpers for the tests of the `db` project, which run against the MariaDB of
 * compose.test.yml through the app's own Prisma client. src/__test__/db/setup.ts
 * empties the database before every test.
 */

export type Role = 'USER' | 'MOD' | 'ADMIN';

/** Deletes every row, children first, so no foreign key is violated. */
export const resetDb = () =>
  prisma.$transaction([
    prisma.memoOnTag.deleteMany(),
    prisma.memoOnUser.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.memo.deleteMany(),
    prisma.tag.deleteMany(),
    prisma.user.deleteMany(),
  ]);

let seeded = 0;

/**
 * Inserts a user directly, with the password column. `password` must already be a hash
 * if the user should be able to log in.
 */
export const seedUser = (overrides: Partial<Prisma.UserCreateInput> = {}): Promise<User> => {
  const n = ++seeded;
  return prisma.user.create({
    data: {
      username: `seeded${n}`,
      password: '',
      email: `seeded${n}@example.com`,
      ...overrides,
    },
    omit: { password: false },
  });
};

/** Stores a refresh token of the user that expires in a minute, under a made-up hash. */
export const seedRefreshToken = (
  user: Pick<User, 'id'>,
  overrides: Partial<Omit<Prisma.RefreshTokenUncheckedCreateInput, 'userId'>> = {},
): Promise<RefreshToken> =>
  prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: `hash-${randomUUID()}`,
      expiresAt: new Date(Date.now() + 60_000),
      familyId: randomUUID(),
      ...overrides,
    },
  });

/** The internal id of the memo with this uuid, or undefined if there is none. */
export const memoIdOf = async (memoUuid: string) =>
  (await prisma.memo.findUnique({ where: { uuid: memoUuid }, select: { id: true } }))?.id;

/** The where clause for the user's assignment to the memo. */
const assignmentOf = async (user: Pick<User, 'id'>, memoUuid: string) => ({
  memoId_userId: { memoId: (await memoIdOf(memoUuid))!, userId: user.id },
});

/** Changes the user's assignment to the memo directly, e.g. to demote a memo's author. */
export const updateAssignment = async (
  user: Pick<User, 'id'>,
  memoUuid: string,
  data: { role?: Role; assignedAt?: Date },
) => {
  await prisma.memoOnUser.update({ where: await assignmentOf(user, memoUuid), data });
};

/** Removes the user's assignment to the memo directly, bypassing the API's checks. */
export const deleteAssignment = async (user: Pick<User, 'id'>, memoUuid: string) => {
  await prisma.memoOnUser.delete({ where: await assignmentOf(user, memoUuid) });
};

/** Every row of every table, in a stable order, to check that a request changed nothing. */
export const snapshotDb = async () => ({
  users: await prisma.user.findMany({ orderBy: { id: 'asc' }, omit: { password: false } }),
  refreshTokens: await prisma.refreshToken.findMany({ orderBy: { id: 'asc' } }),
  memos: await prisma.memo.findMany({ orderBy: { id: 'asc' } }),
  memosOnUsers: await prisma.memoOnUser.findMany({
    orderBy: [{ memoId: 'asc' }, { userId: 'asc' }],
  }),
  tags: await prisma.tag.findMany({ orderBy: { id: 'asc' } }),
  memosOnTags: await prisma.memoOnTag.findMany({ orderBy: [{ memoId: 'asc' }, { tagId: 'asc' }] }),
});

export { prisma };
