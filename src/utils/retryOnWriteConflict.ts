import { Prisma } from '../generated/prisma/client';

/** Prisma's code for a transaction the database rolled back over a write conflict or deadlock. */
export const WRITE_CONFLICT_CODE = 'P2034';

export const isWriteConflict = (err: unknown): boolean =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === WRITE_CONFLICT_CODE;

/**
 * Runs `transaction`, and runs it again when the database rolled it back over a write conflict
 * or a deadlock, up to `attempts` times in all. MySQL and MariaDB resolve a deadlock by rolling
 * back one of the transactions involved and expect it to be retried; the other one holds its
 * locks by then, so the retry waits for it instead of deadlocking again. `transaction` must
 * build its queries on every call, so that each attempt sends them anew.
 */
export const retryOnWriteConflict = async <T>(
  transaction: () => Promise<T>,
  attempts = 3,
): Promise<T> => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await transaction();
    } catch (err) {
      if (attempt >= attempts || !isWriteConflict(err)) throw err;
    }
  }
};
