import { Body, Controller, Delete, HttpCode, Param, ParseEnumPipe, ParseUUIDPipe, Post } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { RoleDto } from '../dtos/role.dto.js';
import { StaffRole } from '../enums/staff-role.enum.js';
import { RolesService } from '../services/roles.service.js';

@RequireRoles('admin')
@Controller('admin/users/:userId/roles')
export class AdminRolesController {
  constructor(private readonly roles: RolesService) {}
  @Post() @HttpCode(200)
  give(@CurrentUser() me: AuthUser, @Param('userId', ParseUUIDPipe) userId: string, @Body() dto: RoleDto) { return this.roles.change(me.id, userId, dto.role, true); }
  @Delete(':role')
  remove(@CurrentUser() me: AuthUser, @Param('userId', ParseUUIDPipe) userId: string, @Param('role', new ParseEnumPipe(StaffRole)) role: StaffRole) { return this.roles.change(me.id, userId, role, false); }
}
