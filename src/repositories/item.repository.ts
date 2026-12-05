import { prisma } from '../config/db';
import { ItemGetPayload, ItemSelect } from '../generated/prisma/models';

/**
 * Allowlist of item fields that may be returned to API clients. The numeric id and the
 * author's id stay internal.
 */
export const publicItemSelect = {
  uuid: true,
  title: true,
  content: true,
  createdAt: true,
  updatedAt: true,
} satisfies ItemSelect;

export type PublicItem = ItemGetPayload<{ select: typeof publicItemSelect }>;

/** Fields of an item to change. Undefined ones are left as they are. */
export type ItemChanges = { title?: string; content?: string };

export class ItemRepository {
  /** The author's items, newest first. */
  async listByAuthor(authorId: number): Promise<PublicItem[]> {
    return prisma.item.findMany({
      where: { authorId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: publicItemSelect,
    });
  }

  async create(authorId: number, title: string, content: string): Promise<PublicItem> {
    return prisma.item.create({
      data: { title, content, authorId },
      select: publicItemSelect,
    });
  }

  /** The item with this uuid if `authorId` wrote it, or null. */
  async findOwned(itemUuid: string, authorId: number): Promise<PublicItem | null> {
    return prisma.item.findFirst({
      where: { uuid: itemUuid, authorId },
      select: publicItemSelect,
    });
  }

  /**
   * For permission checks only: the internal id of the item with this uuid if `authorId`
   * wrote it, or null.
   */
  async findOwnedId(itemUuid: string, authorId: number): Promise<number | null> {
    const item = await prisma.item.findFirst({
      where: { uuid: itemUuid, authorId },
      select: { id: true },
    });
    return item?.id ?? null;
  }

  /**
   * Changes the author's item (Prisma sets `updatedAt`) and returns it, or null if it is
   * gone, e.g. after a concurrent delete. updateMany doesn't throw for a missing row, as
   * update would, and its condition keeps the author check in the write itself. With no
   * changes at all, the item is only read, so `updatedAt` stays.
   */
  async updateOwned(
    id: number,
    authorId: number,
    { title, content }: ItemChanges,
  ): Promise<PublicItem | null> {
    const where = { id, authorId };
    if (title === undefined && content === undefined) {
      return prisma.item.findFirst({ where, select: publicItemSelect });
    }
    const { count } = await prisma.item.updateMany({ where, data: { title, content } });
    if (count === 0) return null;
    return prisma.item.findFirst({ where, select: publicItemSelect });
  }

  /**
   * Deletes the author's item. Returns false if it was already gone, e.g. after a
   * concurrent delete: deleteMany doesn't throw for a missing row, as delete would.
   */
  async deleteOwned(id: number, authorId: number): Promise<boolean> {
    const { count } = await prisma.item.deleteMany({ where: { id, authorId } });
    return count === 1;
  }
}

export const itemRepository = new ItemRepository();
