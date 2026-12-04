import { describe, it, expect } from 'vitest';
import {
  publicMemoAssignmentSelect,
  publicMemoOnUserSelect,
  publicMemoOnUserWithMemoSelect,
  publicMemoSelect,
} from '../../repositories/memo.repository';

// The queries run against a real database in memo.repository.db.test.ts.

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
