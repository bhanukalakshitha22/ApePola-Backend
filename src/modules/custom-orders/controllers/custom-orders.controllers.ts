import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public } from '../../../common/decorators/index.js';
import type { SentFile } from '../../../common/files.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { ChangeRequestDto, CustomCheckoutDto, CustomFilterDto, CustomSettingsDto, NewRequestDto, OfferDto, QuestionDto } from '../dtos/custom-orders.dto.js';
import { CustomOrdersService } from '../services/custom-orders.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);

@Controller('me/custom-requests')
export class MyCustomRequestsController {
  constructor(private readonly custom: CustomOrdersService) {}
  @Post() @UseInterceptors(FilesInterceptor('files', 5, { limits: { fileSize: 10 * 1024 * 1024 } }))
  create(@CurrentUser() me: AuthUser, @Body() dto: NewRequestDto, @UploadedFiles() files?: SentFile[]) { return this.custom.create(me.id, dto, files); }
  @Get() list(@CurrentUser() me: AuthUser, @Query() f: CustomFilterDto) { return this.custom.mine(me.id, f); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.custom.one(me.id, id); }
  @Get(':id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.custom.file(me.id, id, fileId); }
  @Put(':id') change(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ChangeRequestDto) { return this.custom.change(me.id, id, dto); }
  @Post(':id/answer') @HttpCode(200) answer(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: QuestionDto) { return this.custom.answer(me.id, id, dto.text); }
  @Post(':id/accept') @HttpCode(200) accept(@CurrentUser() me: AuthUser, @Id() id: string) { return this.custom.accept(me.id, id); }
  @Post(':id/reject') @HttpCode(200) reject(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.custom.rejectOffer(me.id, id, dto.reason); }
  @Post(':id/cancel') @HttpCode(200) cancel(@CurrentUser() me: AuthUser, @Id() id: string) { return this.custom.cancel(me.id, id); }
  /** Makes the order. Then pay it with POST /me/orders/:number/pay. */
  @Post(':id/checkout') @HttpCode(200) checkout(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: CustomCheckoutDto) { return this.custom.checkout(me.id, id, dto); }
}
@Controller('seller')
export class SellerCustomRequestsController {
  constructor(private readonly custom: CustomOrdersService) {}
  @Get('products/:id/custom-order') settings(@CurrentUser() me: AuthUser, @Id() id: string) { return this.custom.settings(me.id, id); }
  @Put('products/:id/custom-order') save(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: CustomSettingsDto) { return this.custom.saveSettings(me.id, id, dto); }
  @Get('custom-requests') list(@CurrentUser() me: AuthUser, @Query() f: CustomFilterDto) { return this.custom.ofShop(me.id, f); }
  @Get('custom-requests/:id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.custom.one(me.id, id); }
  @Get('custom-requests/:id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.custom.file(me.id, id, fileId); }
  @Post('custom-requests/:id/question') @HttpCode(200) ask(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: QuestionDto) { return this.custom.ask(me.id, id, dto.text); }
  @Post('custom-requests/:id/reject') @HttpCode(200) reject(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.custom.reject(me.id, id, dto.reason); }
  /** Shows the commission and the earnings, and saves nothing. */
  @Post('custom-requests/:id/offer/preview') @HttpCode(200) preview(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: OfferDto) { return this.custom.preview(me.id, id, dto); }
  @Post('custom-requests/:id/offer') @HttpCode(200) offer(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: OfferDto) { return this.custom.offer(me.id, id, dto); }
}
@Public()
@Controller('products/:slug/custom-order')
export class CustomSettingsController {
  constructor(private readonly custom: CustomOrdersService) {}
  @Get() get(@Param('slug') slug: string) { return this.custom.publicSettings(slug); }
}
