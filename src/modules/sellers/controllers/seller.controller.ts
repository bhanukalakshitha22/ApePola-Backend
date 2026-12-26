import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, Patch, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public } from '../../../common/decorators/index.js';
import { UploadDto } from '../../../common/files.js';
import { UpdateStoreDto } from '../../stores/dtos/stores.dto.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { ApplicationDto, ChangeBankAccountDto, ConfirmApplicationDto, DocumentDto, IdentityDto, SubmitDto } from '../dtos/sellers.dto.js';
import { ApplicationsService } from '../services/applications.service.js';

@Controller('seller')
export class SellerController {
  constructor(private readonly applications: ApplicationsService, private readonly stores: StoresService) {}
  @Get('application') view(@CurrentUser() me: AuthUser) { return this.applications.view(me.id); }
  @Put('application') save(@CurrentUser() me: AuthUser, @Body() dto: ApplicationDto) { return this.applications.save(me.id, dto); }
  /** "type" is nic, br or bank_proof. */
  @Post('application/documents') @HttpCode(200) upload(@CurrentUser() me: AuthUser, @Body() dto: DocumentDto) { return this.applications.upload(me.id, dto.type, { by: me.id, key: dto.fileKey }); }
  @Post('application/submit') @HttpCode(200)
  submit(@CurrentUser() me: AuthUser, @Body() dto: SubmitDto) { return this.applications.submit(me.id, dto.termsVersion); }
  /** For an application that staff filled in. The owner confirms with the code. */
  @Public() @Post('application/confirm') @HttpCode(200)
  confirm(@Body() dto: ConfirmApplicationDto) { return this.applications.confirmByOwner(dto); }

  @Put('identity') identity(@CurrentUser() me: AuthUser, @Body() dto: IdentityDto) { return this.applications.changeIdentity(me.id, dto); }
  @Post('bank-account/code') @HttpCode(202)
  async bankCode(@CurrentUser() me: AuthUser) { await this.applications.askBankCode(me.id); return { message: 'We sent you a code.' }; }
  @Put('bank-account') bank(@CurrentUser() me: AuthUser, @Body() dto: ChangeBankAccountDto) { return this.applications.changeBankAccount(me.id, dto); }

  @Get('store') async store(@CurrentUser() me: AuthUser) { return this.stores.mine(await this.applications.approvedBusinessId(me.id)); }
  @Patch('store') async updateStore(@CurrentUser() me: AuthUser, @Body() dto: UpdateStoreDto) { return this.stores.update(await this.applications.approvedBusinessId(me.id), dto); }
  @Put('store/images/:kind') async image(@CurrentUser() me: AuthUser, @Param('kind', new ParseEnumPipe({ logo: 'logo', cover: 'cover' })) kind: 'logo' | 'cover', @Body() dto: UploadDto) { return this.stores.setImage(await this.applications.approvedBusinessId(me.id), kind, { by: me.id, key: dto.fileKey }); }
}
