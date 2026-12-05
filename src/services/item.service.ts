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

export class ItemService {
  /**
   * The internal id of the caller's item. Someone else's item gets the same 403 as a
   * missing one. Check this before anything else, so that callers without access learn
   * nothing from later checks either.
   */
  private async requireOwnItem(itemUuid: string, userId: number): Promise<number> {
    const id = await itemRepository.findOwnedId(itemUuid, userId);
    if (id === null) throw new ForbiddenError(NO_ACCESS);
    return id;
  }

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
    const id = await this.requireOwnItem(itemUuid, userId);
    const item = await itemRepository.updateOwned(id, userId, changes);
    // Deleted since the check: the same answer as for a missing item.
    if (!item) throw new ForbiddenError(NO_ACCESS);
    return toItem(item);
  }

  async deleteItem(itemUuid: string, userId: number): Promise<void> {
    const id = await this.requireOwnItem(itemUuid, userId);
    // Two deletes at once both pass the check; the one that finds the item gone gets a 403.
    if (!(await itemRepository.deleteOwned(id, userId))) throw new ForbiddenError(NO_ACCESS);
  }
}

export const itemService = new ItemService();
