import { itemRepository, type ItemChanges, type PublicItem } from '../repositories/item.repository';
import { Item } from '../dtos/item.dto';
import { ForbiddenError } from '../errors';

/**
 * The answer for an item that doesn't exist and for someone else's alike, so the API
 * doesn't reveal which item uuids exist.
 */
const NO_ACCESS = 'Item not found or you do not have access to it';

const toItem = (item: PublicItem): Item => ({
  uuid: item.uuid,
  title: item.title,
  content: item.content,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

/**
 * Every method looks up items by uuid together with the caller as author, in the same query
 * that reads or writes them. Someone else's item and a missing one are both "not found", so
 * they get the same 403, and nothing else is checked before access.
 */
export class ItemService {
  /** The caller's items, newest first. */
  async listItems(userId: number): Promise<Item[]> {
    return (await itemRepository.listByAuthor(userId)).map(toItem);
  }

  async createItem(userId: number, title: string, content: string): Promise<Item> {
    return toItem(await itemRepository.create(userId, title, content));
  }

  async getItem(itemUuid: string, userId: number): Promise<Item> {
    const item = await itemRepository.findOwned(itemUuid, userId);
    if (!item) throw new ForbiddenError(NO_ACCESS);
    return toItem(item);
  }

  /** Changes the caller's item; fields left out stay as they are. */
  async updateItem(itemUuid: string, changes: ItemChanges, userId: number): Promise<Item> {
    const item = await itemRepository.updateOwned(itemUuid, userId, changes);
    if (!item) throw new ForbiddenError(NO_ACCESS);
    return toItem(item);
  }

  /** Deletes the caller's item. Of two deletes at once, the one that finds it gone gets a 403. */
  async deleteItem(itemUuid: string, userId: number): Promise<void> {
    if (!(await itemRepository.deleteOwned(itemUuid, userId))) {
      throw new ForbiddenError(NO_ACCESS);
    }
  }
}

export const itemService = new ItemService();
