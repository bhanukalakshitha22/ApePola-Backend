import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { BankReferenceDto } from '../../payments/dtos/payments.dto.js';
import { PayoutDto, PayoutFilterDto, StatementDto } from '../dtos/settlements.dto.js';
import { PayoutsService } from '../services/payouts.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('seller')
export class SellerMoneyController {
  constructor(private readonly payouts: PayoutsService) {}
  @Get('balance') balance(@CurrentUser() me: AuthUser) { return this.payouts.balance(me.id); }
  @Get('statement') statement(@CurrentUser() me: AuthUser, @Query() f: StatementDto) { return this.payouts.statement(me.id, f); }
  @Get('payouts') list(@CurrentUser() me: AuthUser, @Query() f: PayoutFilterDto) { return this.payouts.mine(me.id, f); }
  @Post('payouts') request(@CurrentUser() me: AuthUser, @Body() dto: PayoutDto) { return this.payouts.request(me.id, dto.amount); }
}
@RequireRoles('finance')
@Controller('admin/payouts')
export class AdminPayoutsController {
  constructor(private readonly payouts: PayoutsService) {}
  @Get() list(@Query() f: PayoutFilterDto) { return this.payouts.list(f); }
  /** Before the bank transfer. */
  @Post(':id/start') @HttpCode(200) start(@CurrentUser() me: AuthUser, @Id() id: string) { return this.payouts.start(me.id, id); }
  /** After the bank transfer. */
  @Post(':id/paid') @HttpCode(200) paid(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: BankReferenceDto) { return this.payouts.paid(me.id, id, dto.bankReference); }
  @Post(':id/reject') @HttpCode(200) reject(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.payouts.reject(me.id, id, dto.reason); }
}
