import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { ReasonDto } from '../../../common/dtos/page.dto.js';
import type { Upload } from '../../../services/storage/storage.service.js';
import { DeliveredDto, LanguageDto, OrderFilterDto, SendParcelDto } from '../dtos/orders.dto.js';
import { OrderDocumentsService } from '../services/order-documents.service.js';
import { SellerOrdersService } from '../services/seller-orders.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('seller/orders')
export class SellerOrdersController {
  constructor(private readonly orders: SellerOrdersService, private readonly documents: OrderDocumentsService) {}
  @Get() list(@CurrentUser() me: AuthUser, @Query() f: OrderFilterDto) { return this.orders.list(me.id, f); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.one(me.id, id); }
  @Get(':id/packing-slip') @Header('Content-Type', 'text/html; charset=utf-8')
  async slip(@CurrentUser() me: AuthUser, @Id() id: string, @Query() q: LanguageDto) { const { o, p } = await this.orders.find(me.id, id); return this.documents.packingSlip(o, p, q.language ?? 'en'); }
  @Get(':id/proof') proof(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.proof(me.id, id); }

  @Post(':id/accept') @HttpCode(200) accept(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.accept(me.id, id); }
  @Post(':id/reject') @HttpCode(200) reject(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.orders.reject(me.id, id, dto.reason); }
  /** Only for pickup. */
  @Post(':id/ready') @HttpCode(200) ready(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.ready(me.id, id); }
  /** For own delivery and couriers. Also to try again after a failed delivery. */
  @Post(':id/send') @HttpCode(200) send(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: SendParcelDto) { return this.orders.send(me.id, id, dto?.trackingNumber); }
  @Post(':id/failed') @HttpCode(200) failed(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.orders.failed(me.id, id, dto.reason); }
  /** JSON with "code" or "receivedBy", or form data with a photo as "file". */
  @Post(':id/delivered') @HttpCode(200) @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  delivered(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: DeliveredDto, @UploadedFile() file?: Upload) { return this.orders.delivered(me.id, id, dto ?? {}, file); }
  /** After accepting. Also the way to agree when the customer asks to cancel. */
  @Post(':id/cancel') @HttpCode(200) cancel(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.orders.cancel(me.id, id, dto.reason); }
  @Post(':id/refuse-cancel') @HttpCode(200) refuse(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReasonDto) { return this.orders.refuseCancel(me.id, id, dto.reason); }
}
