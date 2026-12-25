import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { ChangeFilterDto } from '../dtos/products.dto.js';
import { ProductChecksService } from '../services/product-checks.service.js';

@RequireRoles('admin')
@Controller('admin')
export class AdminProductsController {
  constructor(private readonly checks: ProductChecksService) {}
  @Get('product-checks') list(@Query() filter: ChangeFilterDto) { return this.checks.list(filter); }
  @Get('product-checks/:id') one(@Param('id', ParseUUIDPipe) id: string) { return this.checks.one(id); }
  @Post('product-checks/:id/approve') @HttpCode(200)
  approve(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.checks.approve(me.id, id); }
  @Post('product-checks/:id/reject') @HttpCode(200)
  reject(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.checks.reject(me.id, id, dto.reason); }
  @Post('products/:id/take-down') @HttpCode(204)
  takeDown(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.checks.takeDown(me.id, id, dto.reason); }
}
