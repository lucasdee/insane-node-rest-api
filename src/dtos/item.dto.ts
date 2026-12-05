import { Example } from '@tsoa/runtime';

/** One of your items. Only its author can see or change it. */
export class Item {
  @Example('123e4567-e89b-12d3-a456-426614174000')
  uuid!: string;

  @Example('My first item')
  title!: string;

  @Example('This is the content of my first item.')
  content!: string;

  @Example('2024-01-01T00:00:00.000Z')
  createdAt!: Date;

  /** When the item was last changed; its creation time if it never was. */
  @Example('2024-01-02T00:00:00.000Z')
  updatedAt!: Date;
}

export class ItemCreateRequest {
  /**
   * @isString Please provide a valid title
   * @minLength 3 Please provide a title that is at least 3 characters long
   * @maxLength 128 Please provide a title that is at most 128 characters long
   */
  @Example('My first item')
  title!: string;

  /**
   * @isString Please provide valid content
   * @minLength 3 Please provide content that is at least 3 characters long
   * @maxLength 10000 Please provide content that is at most 10000 characters long
   */
  @Example('This is the content of my first item.')
  content!: string;
}

/** Changes to an item. Fields left out stay as they are. */
export class ItemUpdateRequest {
  /**
   * @isString Please provide a valid title
   * @minLength 3 Please provide a title that is at least 3 characters long
   * @maxLength 128 Please provide a title that is at most 128 characters long
   */
  @Example('My edited item')
  title?: string;

  /**
   * @isString Please provide valid content
   * @minLength 3 Please provide content that is at least 3 characters long
   * @maxLength 10000 Please provide content that is at most 10000 characters long
   */
  @Example('This is the edited content of my item.')
  content?: string;
}
