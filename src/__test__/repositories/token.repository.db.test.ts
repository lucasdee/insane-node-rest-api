import { describe, it, expect, beforeEach } from 'vitest';
import type { User } from '../../generated/prisma/client';
import { tokenRepository } from '../../repositories/token.repository';
import { prisma, seedRefreshToken, seedUser } from '../helpers/test-db';

const MINUTE = 60_000;

let alice: User;
let bob: User;

/** The hashes of the stored tokens, sorted. */
const storedHashes = async () =>
  (await prisma.refreshToken.findMany({ select: { tokenHash: true } }))
    .map((t) => t.tokenHash)
    .sort();

beforeEach(async () => {
  alice = await seedUser({ username: 'alice' });
  bob = await seedUser({ username: 'bob' });
});

describe('TokenRepository', () => {
  describe('saveRefreshToken', () => {
    it('stores the hash, owner, expiry and family, as not yet rotated', async () => {
      const expiresAt = new Date('2030-01-08T12:00:00.000Z');

      const saved = await tokenRepository.saveRefreshToken(alice.id, 'hash-a', expiresAt, 'fam-a');

      expect(saved).toMatchObject({
        tokenHash: 'hash-a',
        userId: alice.id,
        expiresAt,
        familyId: 'fam-a',
        revoked: false,
      });
      expect(await tokenRepository.findRefreshToken('hash-a')).toEqual(saved);
    });

    it('rejects a hash that is already stored', async () => {
      const expiresAt = new Date(Date.now() + MINUTE);
      await tokenRepository.saveRefreshToken(alice.id, 'hash-a', expiresAt, 'fam-a');

      await expect(
        tokenRepository.saveRefreshToken(bob.id, 'hash-a', expiresAt, 'fam-b'),
      ).rejects.toMatchObject({ code: 'P2002' });
    });

    it('rejects a user that does not exist', async () => {
      await expect(
        tokenRepository.saveRefreshToken(bob.id + 1000, 'hash-a', new Date(), 'fam-a'),
      ).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  it('findRefreshToken returns null for an unknown hash', async () => {
    await seedRefreshToken(alice, { tokenHash: 'hash-a' });

    expect(await tokenRepository.findRefreshToken('hash-b')).toBeNull();
  });

  describe('markRefreshTokenRotated', () => {
    it('revokes an active token once, and keeps it', async () => {
      await seedRefreshToken(alice, { tokenHash: 'hash-a' });

      expect(await tokenRepository.markRefreshTokenRotated('hash-a')).toBe(true);
      expect(await tokenRepository.markRefreshTokenRotated('hash-a')).toBe(false);
      expect(await tokenRepository.findRefreshToken('hash-a')).toMatchObject({ revoked: true });
    });

    it('returns false for an unknown token', async () => {
      expect(await tokenRepository.markRefreshTokenRotated('hash-a')).toBe(false);
    });

    it('lets exactly one of several concurrent calls rotate the token', async () => {
      await seedRefreshToken(alice, { tokenHash: 'hash-a' });

      const results = await Promise.all(
        Array.from({ length: 5 }, () => tokenRepository.markRefreshTokenRotated('hash-a')),
      );

      expect(results.filter(Boolean)).toHaveLength(1);
    });
  });

  it('revokeRefreshToken deletes the token, and is true only for the call that did', async () => {
    await seedRefreshToken(alice, { tokenHash: 'hash-a' });
    await seedRefreshToken(alice, { tokenHash: 'hash-b' });

    expect(await tokenRepository.revokeRefreshToken('hash-a')).toBe(true);
    expect(await tokenRepository.revokeRefreshToken('hash-a')).toBe(false);
    expect(await storedHashes()).toEqual(['hash-b']);
  });

  it('revokeTokenFamily deletes every token of the family, and only those', async () => {
    await seedRefreshToken(alice, { tokenHash: 'hash-a1', familyId: 'fam-a' });
    await seedRefreshToken(alice, { tokenHash: 'hash-a2', familyId: 'fam-a', revoked: true });
    await seedRefreshToken(alice, { tokenHash: 'hash-b', familyId: 'fam-b' });

    expect(await tokenRepository.revokeTokenFamily('fam-a')).toEqual({ count: 2 });
    expect(await storedHashes()).toEqual(['hash-b']);
  });

  it('revokeAllUserRefreshTokens deletes every token of the user, and only those', async () => {
    await seedRefreshToken(alice, { tokenHash: 'hash-a1' });
    await seedRefreshToken(alice, { tokenHash: 'hash-a2' });
    await seedRefreshToken(bob, { tokenHash: 'hash-b' });

    expect(await tokenRepository.revokeAllUserRefreshTokens(alice.id)).toEqual({ count: 2 });
    expect(await storedHashes()).toEqual(['hash-b']);
  });

  it('revokeExpiredTokens deletes only the tokens that expired', async () => {
    const now = Date.now();
    await seedRefreshToken(alice, { tokenHash: 'expired', expiresAt: new Date(now - MINUTE) });
    await seedRefreshToken(bob, { tokenHash: 'just-expired', expiresAt: new Date(now - 1000) });
    await seedRefreshToken(alice, { tokenHash: 'active', expiresAt: new Date(now + MINUTE) });

    expect(await tokenRepository.revokeExpiredTokens()).toEqual({ count: 2 });
    expect(await storedHashes()).toEqual(['active']);
  });
});
