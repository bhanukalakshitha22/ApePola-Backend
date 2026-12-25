import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { DirectoryDto, OfferDto, ProfileDto } from '../dtos/b2b.dto.js';
import { AccessService } from '../services/access.service.js';
import { DirectoryService } from '../services/directory.service.js';
import { OffersService } from '../services/offers.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('b2b')
export class B2bController {
  constructor(private readonly directory: DirectoryService, private readonly access: AccessService) {}
  /** `isActive` says if this business can use wholesale now. */
  @Get('profile') profile(@CurrentUser() me: AuthUser) { return this.directory.profile(me.id); }
  @Put('profile') save(@CurrentUser() me: AuthUser, @Body() dto: ProfileDto) { return this.directory.saveProfile(me.id, dto); }
  @Get('businesses') search(@CurrentUser() me: AuthUser, @Query() f: DirectoryDto) { return this.directory.search(me.id, f); }
  @Get('businesses/:id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.directory.one(me.id, id); }
  @Get('blocked') blocked(@CurrentUser() me: AuthUser) { return this.access.blocked(me.id); }
  /** Stops messages in both directions. */
  @Put('blocked/:id') @HttpCode(204) block(@CurrentUser() me: AuthUser, @Id() id: string) { return this.access.block(me.id, id); }
  @Delete('blocked/:id') @HttpCode(204) unblock(@CurrentUser() me: AuthUser, @Id() id: string) { return this.access.unblock(me.id, id); }
}
@Controller('b2b/offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}
  @Get() list(@CurrentUser() me: AuthUser) { return this.offers.mine(me.id); }
  @Post() add(@CurrentUser() me: AuthUser, @Body() dto: OfferDto) { return this.offers.save(me.id, dto); }
  @Put(':id') change(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: OfferDto) { return this.offers.save(me.id, dto, id); }
  @Delete(':id') @HttpCode(204) remove(@CurrentUser() me: AuthUser, @Id() id: string) { return this.offers.remove(me.id, id); }
}
