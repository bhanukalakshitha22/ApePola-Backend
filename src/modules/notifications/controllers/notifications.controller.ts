import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { NotificationsService } from '../services/notifications.service.js';

@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}
  @Get() inbox(@CurrentUser() me: AuthUser, @Query() page: PageDto) { return this.notifications.inbox(me.id, page); }
  @Post('read') @HttpCode(204) read(@CurrentUser() me: AuthUser) { return this.notifications.markRead(me.id); }
}
