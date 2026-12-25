import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { PromoCodeDto } from '../dtos/promotions.dto.js';
import { PromotionsService } from '../services/promotions.service.js';

@RequireRoles('admin')
@Controller('admin/promo-codes')
export class AdminPromotionsController {
  constructor(private readonly promotions: PromotionsService) {}
  @Get() list() { return this.promotions.list(); }
  @Post() add(@CurrentUser() me: AuthUser, @Body() dto: PromoCodeDto) { return this.promotions.save(me.id, dto); }
  @Put(':id') change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PromoCodeDto) { return this.promotions.save(me.id, dto, id); }
}
