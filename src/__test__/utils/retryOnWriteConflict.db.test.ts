import { describe, it, expect } from 'vitest';
import { isWriteConflict, retryOnWriteConflict } from '../../utils/retryOnWriteConflict';
import { prisma, seedUser } from '../helpers/test-db';

/** A promise and the function that resolves it. */
const signal = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe('retryOnWriteConflict against MariaDB', () => {
  it('runs a transaction again that the database rolled back as a deadlock', async () => {
    const [a, b] = [await seedUser(), await seedUser()];
    const aLocked = signal();
    const bLocked = signal();
    const errors: unknown[] = [];
    let attempts = 0;

    /**
     * Locks the row `first`, waits until the other transaction has locked its row, then
     * locks `second`. Run in opposite order, the two transactions wait for each other,
     * and MariaDB always rolls one of them back. On the retry, the signals have resolved
     * already, so it waits only for the other transaction to commit.
     */
    const lockBoth = (first: number, second: number, locked: () => void, other: Promise<void>) =>
      retryOnWriteConflict(async () => {
        attempts++;
        try {
          await prisma.$transaction(async (tx) => {
            await tx.user.update({ where: { id: first }, data: { displayName: 'first' } });
            locked();
            await other;
            await tx.user.update({ where: { id: second }, data: { displayName: 'second' } });
          });
        } catch (err) {
          errors.push(err);
          throw err;
        }
      });

    await Promise.all([
      lockBoth(a.id, b.id, aLocked.resolve, bLocked.promise),
      lockBoth(b.id, a.id, bLocked.resolve, aLocked.promise),
    ]);

    // Exactly one deadlock, which Prisma reports as P2034, and one retry that succeeded.
    expect(errors).toHaveLength(1);
    expect(isWriteConflict(errors[0])).toBe(true);
    expect(attempts).toBe(3);
  });
});
