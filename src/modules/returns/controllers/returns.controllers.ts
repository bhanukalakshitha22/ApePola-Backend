import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import type { SentFile } from '../../../common/files.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import { AgreeDto, AskReturnDto, ClaimFilterDto, ClaimPaidDto, ReceivedDto, ReplacementDto, ReturnFilterDto, SellerAnswerDto, StaffReturnFilterDto, SupportDecisionDto } from '../dtos/returns.dto.js';
import { ReturnsService } from '../services/returns.service.js';
import { ReturnSupportService } from '../services/return-support.service.js';

const Id = (name = 'id') => Param(name, ParseUUIDPipe);
const Files = () => UseInterceptors(FilesInterceptor('files', 5, { limits: { fileSize: 10 * 1024 * 1024 } }));

@Controller('me/returns')
export class MyReturnsController {
  constructor(private readonly returns: ReturnsService) {}
  @Post() @Files() ask(@CurrentUser() me: AuthUser, @Body() dto: AskReturnDto, @UploadedFiles() files?: SentFile[]) { return this.returns.ask(me.id, dto, files); }
  @Get() list(@CurrentUser() me: AuthUser, @Query() f: ReturnFilterDto) { return this.returns.mine(me.id, f); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.returns.one(me.id, id); }
  /** A link that works for 5 minutes. */
  @Get(':id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.returns.file(me.id, id, fileId); }
  @Post(':id/agree') @HttpCode(200) agree(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: AgreeDto) { return this.returns.agree(me.id, id, dto); }
  @Post(':id/support') @HttpCode(200) support(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.returns.askSupport(me.id, id, dto.reason); }
  @Post(':id/replacement-received') @HttpCode(200) confirm(@CurrentUser() me: AuthUser, @Id() id: string) { return this.returns.confirmReplacement(me.id, id); }
  @Post(':id/withdraw') @HttpCode(200) withdraw(@CurrentUser() me: AuthUser, @Id() id: string) { return this.returns.withdraw(me.id, id); }
}
@Controller('seller/returns')
export class SellerReturnsController {
  constructor(private readonly returns: ReturnsService) {}
  @Get() list(@CurrentUser() me: AuthUser, @Query() f: ReturnFilterDto) { return this.returns.ofShop(me.id, f); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.returns.one(me.id, id); }
  @Get(':id/files/:fileId') file(@CurrentUser() me: AuthUser, @Id() id: string, @Id('fileId') fileId: string) { return this.returns.file(me.id, id, fileId); }
  @Post(':id/answer') @HttpCode(200) @Files() answer(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: SellerAnswerDto, @UploadedFiles() files?: SentFile[]) { return this.returns.answer(me.id, id, dto, files); }
  @Post(':id/received') @HttpCode(200) received(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReceivedDto) { return this.returns.received(me.id, id, dto); }
  @Post(':id/replacement-sent') @HttpCode(200) replaced(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReplacementDto) { return this.returns.replacementSent(me.id, id, dto.trackingNumber); }
}
@RequireRoles('admin', 'support')
@Controller('admin/returns')
export class AdminReturnsController {
  constructor(private readonly support: ReturnSupportService, private readonly returns: ReturnsService) {}
  @Get() list(@Query() f: StaffReturnFilterDto) { return this.support.list(f); }
  @Get(':id') one(@Id() id: string) { return this.support.one(id); }
  @Get(':id/files/:fileId') file(@Id() id: string, @Id('fileId') fileId: string) { return this.returns.link(id, fileId); }
  @Post(':id/decide') @HttpCode(200) decide(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: SupportDecisionDto) { return this.support.decide(me.id, id, dto); }
}
@RequireRoles('finance')
@Controller('admin/courier-claims')
export class CourierClaimsController {
  constructor(private readonly support: ReturnSupportService) {}
  @Get() list(@Query() f: ClaimFilterDto) { return this.support.claims(f); }
  @Post(':id/received') @HttpCode(204) received(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ClaimPaidDto) { return this.support.claimPaid(me.id, id, dto); }
  @Post(':id/give-up') @HttpCode(204) lost(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.support.claimLost(me.id, id, dto.reason); }
}
