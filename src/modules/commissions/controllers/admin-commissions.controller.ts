import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { RatesDto, SpecialRatesDto } from '../dtos/commissions.dto.js';
import { CommissionsService } from '../services/commissions.service.js';

/** A change is used for new orders only (4.4). */
@RequireRoles('admin')
@Controller('admin/commission-rates')
export class AdminCommissionsController {
  constructor(private readonly commissions: CommissionsService) {}
  @Get() list() { return this.commissions.list(); }
  @Put() change(@CurrentUser() me: AuthUser, @Body() dto: RatesDto) { return this.commissions.save(me.id, dto); }
  @Post('special') special(@CurrentUser() me: AuthUser, @Body() dto: SpecialRatesDto) { return this.commissions.save(me.id, dto, { storeId: dto.storeId, endsAt: dto.endsAt }); }
  @Delete('special/:storeId') @HttpCode(200) end(@CurrentUser() me: AuthUser, @Param('storeId', ParseUUIDPipe) storeId: string) { return this.commissions.endSpecial(me.id, storeId); }
}
