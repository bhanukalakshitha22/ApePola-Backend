import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { DeclineDto, InquiryDto, QuotationDto } from '../dtos/quotations.dto.js';
import { QuotationsService } from '../services/quotations.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('b2b')
export class QuotationsController {
  constructor(private readonly quotations: QuotationsService) {}
  @Post('inquiries') ask(@CurrentUser() me: AuthUser, @Body() dto: InquiryDto) { return this.quotations.ask(me.id, dto); }
  @Get('conversations/:id/inquiries') inquiries(@CurrentUser() me: AuthUser, @Id() id: string) { return this.quotations.inquiries(me.id, id); }
  @Get('conversations/:id/quotations') list(@CurrentUser() me: AuthUser, @Id() id: string) { return this.quotations.list(me.id, id); }
  @Post('conversations/:id/quotations') quote(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: QuotationDto) { return this.quotations.quote(me.id, id, dto); }
  @Post('quotations/:id/accept') @HttpCode(200) accept(@CurrentUser() me: AuthUser, @Id() id: string) { return this.quotations.accept(me.id, id); }
  @Post('quotations/:id/decline') @HttpCode(200) decline(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: DeclineDto) { return this.quotations.decline(me.id, id, dto?.reason); }
  @Post('quotations/:id/ask-changes') @HttpCode(200) changes(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.quotations.askChanges(me.id, id, dto.reason); }
}
