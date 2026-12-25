import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { UserFilterDto } from '../dtos/users.dto.js';
import { UsersService } from '../services/users.service.js';

@RequireRoles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly users: UsersService) { }
  @Get() search(@Query() filter: UserFilterDto) { return this.users.search(filter); }
  @Post(':id/suspend') @HttpCode(200)
  suspend(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.users.setSuspended(me.id, id, true, dto.reason); }
  @Post(':id/reactivate') @HttpCode(200)
  reactivate(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.users.setSuspended(me.id, id, false, dto.reason); }
}
