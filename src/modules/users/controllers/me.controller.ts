import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { AddressDto, UpdateProfileDto } from '../dtos/users.dto.js';
import { AddressesService } from '../services/addresses.service.js';
import { UsersService } from '../services/users.service.js';

@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService, private readonly addresses: AddressesService) {}
  @Get() profile(@CurrentUser() me: AuthUser) { return this.users.profile(me.id); }
  @Patch() update(@CurrentUser() me: AuthUser, @Body() dto: UpdateProfileDto) { return this.users.updateProfile(me.id, dto); }
  @Get('addresses') list(@CurrentUser() me: AuthUser) { return this.addresses.list(me.id); }
  @Post('addresses') add(@CurrentUser() me: AuthUser, @Body() dto: AddressDto) { return this.addresses.save(me.id, dto); }
  @Put('addresses/:id') change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AddressDto) { return this.addresses.save(me.id, dto, id); }
  @Delete('addresses/:id') remove(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.addresses.remove(me.id, id); }
}
