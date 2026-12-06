import { describe, it, expect, vi, beforeEach } from 'vitest';
import { itemService } from '../../services/item.service';
import { itemRepository } from '../../repositories/item.repository';
import { ForbiddenError } from '../../errors';

vi.mock('../../repositories/item.repository', () => ({
  itemRepository: {
    listByAuthor: vi.fn(),
    create: vi.fn(),
    findOwned: vi.fn(),
    updateOwned: vi.fn(),
    deleteOwned: vi.fn(),
  },
}));

const items = vi.mocked(itemRepository);

const NO_ACCESS = 'Item not found or you do not have access to it';

const publicItem = {
  uuid: 'item-uuid',
  title: 'Title',
  content: 'Content',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-02T00:00:00.000Z'),
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe('ItemService.listItems', () => {
  it('returns the caller’s items', async () => {
    items.listByAuthor.mockResolvedValue([publicItem]);

    expect(await itemService.listItems(7)).toEqual([publicItem]);
    expect(items.listByAuthor).toHaveBeenCalledWith(7);
  });
});

describe('ItemService.createItem', () => {
  it('creates the item for the caller', async () => {
    items.create.mockResolvedValue(publicItem);

    expect(await itemService.createItem(7, 'Title', 'Content')).toEqual(publicItem);
    expect(items.create).toHaveBeenCalledWith(7, 'Title', 'Content');
  });
});

describe('ItemService.getItem', () => {
  it('returns the caller’s item', async () => {
    items.findOwned.mockResolvedValue(publicItem);

    expect(await itemService.getItem('item-uuid', 7)).toEqual(publicItem);
    expect(items.findOwned).toHaveBeenCalledWith('item-uuid', 7);
  });

  it('answers an item the caller doesn’t own as if it did not exist', async () => {
    items.findOwned.mockResolvedValue(null);

    await expect(itemService.getItem('item-uuid', 7)).rejects.toEqual(
      new ForbiddenError(NO_ACCESS),
    );
  });
});

describe('ItemService.updateItem', () => {
  it('changes the caller’s item', async () => {
    items.updateOwned.mockResolvedValue({ ...publicItem, title: 'New' });

    const item = await itemService.updateItem('item-uuid', { title: 'New' }, 7);

    expect(item.title).toBe('New');
    expect(items.updateOwned).toHaveBeenCalledWith('item-uuid', 7, { title: 'New' });
  });

  it('answers an item the caller doesn’t own, or a missing one, with a 403', async () => {
    items.updateOwned.mockResolvedValue(null);

    await expect(itemService.updateItem('item-uuid', { title: 'New' }, 7)).rejects.toEqual(
      new ForbiddenError(NO_ACCESS),
    );
  });
});

describe('ItemService.deleteItem', () => {
  it('deletes the caller’s item', async () => {
    items.deleteOwned.mockResolvedValue(true);

    await itemService.deleteItem('item-uuid', 7);

    expect(items.deleteOwned).toHaveBeenCalledWith('item-uuid', 7);
  });

  it('answers an item the caller doesn’t own, or a missing one, with a 403', async () => {
    items.deleteOwned.mockResolvedValue(false);

    await expect(itemService.deleteItem('item-uuid', 7)).rejects.toEqual(
      new ForbiddenError(NO_ACCESS),
    );
  });
});
