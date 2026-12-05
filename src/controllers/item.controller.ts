import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Path,
  Post,
  Request,
  Response,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from '@tsoa/runtime';
import { AuthenticatedRequest } from './types';
import { itemService } from '../services/item.service';
import { Item, ItemCreateRequest, ItemUpdateRequest } from '../dtos/item.dto';

@Route('items')
@Tags('Items')
export class ItemsController extends Controller {
  /** Lists your items, newest first. */
  @Get('')
  @Security('jwt')
  @SuccessResponse(200, 'OK')
  public async listItems(@Request() req: AuthenticatedRequest): Promise<Item[]> {
    return await itemService.listItems(req.user!.userId);
  }

  @Post('')
  @Security('jwt')
  @SuccessResponse(201, 'Created')
  public async createItem(
    @Request() req: AuthenticatedRequest,
    @Body() body: ItemCreateRequest,
  ): Promise<Item> {
    return await itemService.createItem(req.user!.userId, body.title, body.content);
  }

  @Get('{itemUuid}')
  @Security('jwt')
  @SuccessResponse(200, 'OK')
  @Response(403, 'Item not found or you do not have access to it')
  public async getItem(
    @Request() req: AuthenticatedRequest,
    @Path() itemUuid: string,
  ): Promise<Item> {
    return await itemService.getItem(itemUuid, req.user!.userId);
  }

  /** Changes your item's title and content. Fields left out stay as they are. */
  @Patch('{itemUuid}')
  @Security('jwt')
  @SuccessResponse(200, 'OK')
  @Response(403, 'Item not found or you do not have access to it')
  public async updateItem(
    @Request() req: AuthenticatedRequest,
    @Path() itemUuid: string,
    @Body() body: ItemUpdateRequest,
  ): Promise<Item> {
    return await itemService.updateItem(itemUuid, body, req.user!.userId);
  }

  @Delete('{itemUuid}')
  @Security('jwt')
  @SuccessResponse(204, 'No Content')
  @Response(403, 'Item not found or you do not have access to it')
  public async deleteItem(
    @Request() req: AuthenticatedRequest,
    @Path() itemUuid: string,
  ): Promise<void> {
    await itemService.deleteItem(itemUuid, req.user!.userId);
  }
}
