import {
  Body,
  Controller,
  Delete,
  Get,
  Middlewares,
  Route,
  Security,
  Tags,
  Request,
  Response,
  QueryParam,
} from '@tsoa/runtime';
import { AuthenticatedRequest } from './types';
import { userService } from '../services/user.service';
import { DeleteAccountRequest, User, UserSummary } from '../dtos/user.dto';
import { NotFoundError } from '../errors';
import { deleteAccountRateLimit } from '../middlewares/rateLimit';
import { clearRefreshCookie } from '../utils/cookie';

@Route('users')
@Tags('Users')
export class UserController extends Controller {
  /**
   * Lists other users, ordered by username, for example to pick whom to assign a memo to.
   * Only uuid, username and display name are returned. You are never in the list.
   * @param search Only users whose username or display name contains this, ignoring case.
   * @minLength search 1 Please provide at least 1 character to search for
   * @maxLength search 64 Please provide at most 64 characters to search for
   * @param limit How many users to return, 20 by default.
   * @isInt limit Please provide a whole number
   * @minimum limit 1 Please provide a limit of at least 1
   * @maximum limit 50 Please provide a limit of at most 50
   * @param offset How many users to skip, for paging.
   * @isInt offset Please provide a whole number
   * @minimum offset 0 Please provide an offset of at least 0
   */
  @Get('')
  @Security('jwt')
  public async searchUsers(
    @Request() req: AuthenticatedRequest,
    @QueryParam() search?: string,
    @QueryParam() limit?: number,
    @QueryParam() offset?: number,
  ): Promise<UserSummary[]> {
    return await userService.searchUsers(req.user!.userId, { search, limit, offset });
  }

  @Get('me')
  @Security('jwt')
  @Response(404, 'User not found')
  public async getProfile(@Request() req: AuthenticatedRequest): Promise<User> {
    const user = await userService.getUser(req.user!.userId);
    if (!user) throw new NotFoundError('User not found');

    return user;
  }

  /**
   * Deletes your account, after checking your password. With it go the memos you wrote
   * (for everyone they are assigned to), the assignments you made to other users' memos,
   * your own assignments to them, and all your sessions. Tags stay. This can't be undone.
   * Access tokens already issued stay valid until they expire, but no longer find the account.
   */
  @Delete('me')
  @Security('jwt')
  @Middlewares(deleteAccountRateLimit)
  @Response(204, 'No Content')
  @Response(403, 'Incorrect password')
  @Response(404, 'User not found')
  @Response(429, 'Too many requests, please try again later')
  public async deleteAccount(
    @Request() req: AuthenticatedRequest,
    @Body() body: DeleteAccountRequest,
  ): Promise<void> {
    await userService.deleteAccount(req.user!.userId, body.password);
    // The refresh tokens are gone with the account, so the cookie is of no use any more.
    this.setHeader('Set-Cookie', clearRefreshCookie());
  }
}
