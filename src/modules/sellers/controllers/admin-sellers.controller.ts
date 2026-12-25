import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, UploadedFile } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import type { Upload } from '../../../services/storage/storage.service.js';
import { ApplicationDto, BankFilterDto, DocumentTypeDto, HelpOwnerDto, SellerFilterDto } from '../dtos/sellers.dto.js';
import { ApplicationStatus as S } from '../enums/sellers.enums.js';
import { ApplicationsService } from '../services/applications.service.js';
import { ReviewsService } from '../services/reviews.service.js';
import { oneFile } from './seller.controller.js';

@RequireRoles('admin')
@Controller('admin/sellers')
export class AdminSellersController {
  constructor(private readonly reviews: ReviewsService) {}
  @Get() list(@Query() filter: SellerFilterDto) { return this.reviews.list(filter); }
  @Get(':id') one(@Param('id', ParseUUIDPipe) id: string) { return this.reviews.one(id); }
  @Post(':id/start-review') @HttpCode(200)
  start(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reviews.decide(me.id, id, S.UnderReview); }
  @Post(':id/approve') @HttpCode(200)
  approve(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reviews.decide(me.id, id, S.Approved); }
  @Post(':id/reject') @HttpCode(200)
  reject(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.reviews.decide(me.id, id, S.Rejected, dto.reason); }
  @Post(':id/ask-more') @HttpCode(200)
  more(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.reviews.decide(me.id, id, S.MoreInfo, dto.reason); }
}

@Controller('admin/documents')
export class AdminDocumentsController {
  constructor(private readonly reviews: ReviewsService) {}
  /** A link that works for 5 minutes (SEL-02, QLT-04). */
  @RequireRoles('admin', 'finance') @Post(':id/link') @HttpCode(200)
  link(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reviews.documentLink(me.id, id); }
  @RequireRoles('admin') @Post(':id/approve') @HttpCode(200)
  approve(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reviews.decideDocument(me.id, id, true); }
  @RequireRoles('admin') @Post(':id/reject') @HttpCode(200)
  reject(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.reviews.decideDocument(me.id, id, false, dto.reason); }
}

@RequireRoles('finance')
@Controller('admin/bank-accounts')
export class AdminBankAccountsController {
  constructor(private readonly reviews: ReviewsService) {}
  @Get() list(@Query() filter: BankFilterDto) { return this.reviews.bankAccounts(filter); }
  @Post(':id/approve') @HttpCode(200)
  approve(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reviews.decideBankAccount(me.id, id, true); }
  @Post(':id/reject') @HttpCode(200)
  reject(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.reviews.decideBankAccount(me.id, id, false, dto.reason); }
}

/** Staff fill in the form for someone who needs help. Only the owner can send it (SEL-07). */
@RequireRoles('admin', 'support')
@Controller('admin/help-applications')
export class HelpApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}
  @Post() start(@CurrentUser() me: AuthUser, @Body() dto: HelpOwnerDto) { return this.applications.helpOwner(me.id, dto); }
  @Put(':userId') save(@Param('userId', ParseUUIDPipe) userId: string, @Body() dto: ApplicationDto) { return this.applications.save(userId, dto); }
  @Post(':userId/documents') @HttpCode(200) @oneFile()
  upload(@Param('userId', ParseUUIDPipe) userId: string, @Body() dto: DocumentTypeDto, @UploadedFile() file: Upload) { return this.applications.upload(userId, dto.type, file); }
  @Post(':userId/ask-owner') @HttpCode(202)
  async ask(@CurrentUser() me: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) { await this.applications.askOwnerToConfirm(me.id, userId); return { message: 'We sent the owner a code.' }; }
}
