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
   * Changes the item with this uuid if `authorId` wrote it (Prisma sets `updatedAt`) and
   * returns it. Returns null for someone else's item and for a missing one, including one a
   * concurrent request deleted: updateMany doesn't throw for a missing row, as update
   * would, and its condition makes the author check part of the write. With no changes at
   * all, the item is only read, so `updatedAt` stays.
   */
  async updateOwned(
    itemUuid: string,
    authorId: number,
    { title, content }: ItemChanges,
  ): Promise<PublicItem | null> {
    const where = { uuid: itemUuid, authorId };
    if (title === undefined && content === undefined) {
      return prisma.item.findFirst({ where, select: publicItemSelect });
    }
    const { count } = await prisma.item.updateMany({ where, data: { title, content } });
    if (count === 0) return null;
    return prisma.item.findFirst({ where, select: publicItemSelect });
  }

  /**
   * Deletes the item with this uuid if `authorId` wrote it. Returns false for someone
   * else's item and for a missing one, including one a concurrent request deleted first:
   * deleteMany doesn't throw for a missing row, as delete would.
   */
  async deleteOwned(itemUuid: string, authorId: number): Promise<boolean> {
    const { count } = await prisma.item.deleteMany({ where: { uuid: itemUuid, authorId } });
    return count === 1;
  }
}

export const itemRepository = new ItemRepository();
