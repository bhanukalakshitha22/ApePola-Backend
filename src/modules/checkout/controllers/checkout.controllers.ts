import { Body, Controller, ForbiddenException, Get, HttpCode, Logger, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { UploadDto } from '../../../common/files.js';
import { CurrentUser, Public, RequireRoles } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { PayHereService } from '../../../services/payhere/payhere.service.js';
import { BankReferenceDto, RefundFilterDto, SlipFilterDto } from '../../payments/dtos/payments.dto.js';
import { PayerDto, PayOrderDto } from '../dtos/checkout.dto.js';
import { CheckoutService } from '../services/checkout.service.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { RefundListService } from '../services/refund-list.service.js';
import { SlipsService } from '../services/slips.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller()
export class CheckoutController {
  private readonly log = new Logger('PayHere');
  constructor(private readonly checkout: CheckoutService, private readonly slips: SlipsService, private readonly payhere: PayHereService) {}
  @Public() @Get('payment-methods') methods() { return this.checkout.methods(); }

  /** Card and LankaQR: the website sends "form.fields" to "form.url". Bank: shows the account to pay to. */
  @Post('me/orders/:number/pay') @HttpCode(200) pay(@CurrentUser() me: AuthUser, @Param('number') number: string, @Body() dto: PayOrderDto) { return this.checkout.payOrder(me.id, number, dto); }
  @Get('me/orders/:number/bank-account') bank(@CurrentUser() me: AuthUser, @Param('number') number: string) { return this.checkout.bankTransfer(me.id, number); }
  /** A photo or PDF of the slip. */
  @Post('me/orders/:number/slip') @HttpCode(200) slip(@CurrentUser() me: AuthUser, @Param('number') number: string, @Body() dto: UploadDto) { return this.slips.upload(me.id, number, dto.fileKey); }
  @Get('me/orders/:number/payments') payments(@CurrentUser() me: AuthUser, @Param('number') number: string) { return this.checkout.ofOrder(me.id, number); }
  @Post('seller/plan/pay') @HttpCode(200) plan(@CurrentUser() me: AuthUser, @Body() dto: PayerDto) { return this.checkout.payPlan(me.id, dto ?? {}); }

  /** Only for PayHere's server. Anyone can call this address, so the signature is checked first. */
  @Public() @Post('payhere/notify') @HttpCode(200)
  async notify(@Body() m: Record<string, unknown>) {
    if (!m || !this.payhere.isGenuine(m)) {
      this.log.warn('A message with a wrong signature was refused');
      throw new ForbiddenException({ code: 'SIGNATURE', message: 'Wrong signature.' });
    }
    // The name and the card digits are not needed, so they are not saved (PAY-08).
    const { card_holder_name: _n, card_no: _c, card_expiry: _e, md5sig: _m, ...payload } = m;
    await this.checkout.fromGateway(String(m.order_id), { gatewayRef: String(m.payment_id), status: Number(m.status_code), amount: String(m.payhere_amount), currency: String(m.payhere_currency), method: m.method ? String(m.method) : null, payload });
    return { ok: true };
  }
}
@RequireRoles('finance')
@Controller('admin/slips')
export class AdminSlipsController {
  constructor(private readonly slips: SlipsService) {}
  @Get() list(@Query() f: SlipFilterDto) { return this.slips.list(f); }
  @Get(':id/file') file(@Id() id: string) { return this.slips.file(id); }
  @Post(':id/approve') @HttpCode(200) approve(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: BankReferenceDto) { return this.slips.approve(me.id, id, dto.bankReference); }
  @Post(':id/reject') @HttpCode(200) reject(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.slips.reject(me.id, id, dto.reason); }
}
@RequireRoles('finance')
@Controller('admin/refunds')
export class AdminRefundsController {
  constructor(private readonly refunds: RefundsService, private readonly lists: RefundListService) {}
  @Get() list(@Query() f: RefundFilterDto) { return this.lists.list(f); }
  @Post(':id/approve') @HttpCode(200) approve(@CurrentUser() me: AuthUser, @Id() id: string) { return this.refunds.approve(me.id, id); }
  @Post(':id/paid') @HttpCode(200) paid(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: BankReferenceDto) { return this.refunds.markPaid(me.id, id, dto.bankReference); }
  @Post(':id/failed') @HttpCode(200) failed(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.refunds.markFailed(me.id, id, dto.reason); }
  /** Asks the buyer for a bank account: when PayHere cannot give it back, or when the bank did not accept the account. */
  @Post(':id/use-bank') @HttpCode(200) useBank(@CurrentUser() me: AuthUser, @Id() id: string) { return this.refunds.useBank(me.id, id); }
}
