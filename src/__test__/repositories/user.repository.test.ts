import { describe, it, expect, vi } from 'vitest';
import { publicUserSelect, userSummarySelect } from '../../repositories/user.repository';

// The queries run against a real database in user.repository.db.test.ts.
vi.mock('../../config/db', () => ({ prisma: {} }));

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
