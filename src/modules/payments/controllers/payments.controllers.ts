import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { BankDetailsDto, FeeDto, PaymentFilterDto } from '../dtos/payments.dto.js';
import { PaymentsService } from '../services/payments.service.js';
import { RefundsService } from '../services/refunds.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('me/refunds')
export class MyRefundsController {
  constructor(private readonly refunds: RefundsService) {}
  @Get() list(@CurrentUser() me: AuthUser) { return this.refunds.mine(me.id); }
  /** Needed when the order was paid by bank transfer. */
  @Put(':id/bank-account') account(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: BankDetailsDto) { return this.refunds.setAccount(me.id, id, dto); }
}

/** Finance work needs the finance role, even for an administrator (ADM-02). */
@RequireRoles('finance')
@Controller('admin/payments')
export class AdminPaymentsController {
  constructor(private readonly payments: PaymentsService) {}
  @Get() list(@Query() f: PaymentFilterDto) { return this.payments.search(f); }
  @Put(':id/fee') fee(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: FeeDto) { return this.payments.setFee(me.id, id, dto.fee); }
}
