import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { PageDto, ReasonDto } from '../../../common/dtos/page.dto.js';
import { LanguageDto, PlaceOrderDto } from '../dtos/orders.dto.js';
import { OrderDocumentsService } from '../services/order-documents.service.js';
import { OrdersService } from '../services/orders.service.js';

@Controller('me/orders')
export class MyOrdersController {
  constructor(private readonly orders: OrdersService, private readonly documents: OrderDocumentsService) {}
  /** Orders everything in the saved cart. */
  @Post() place(@CurrentUser() me: AuthUser, @Body() dto: PlaceOrderDto) { return this.orders.place(me.id, dto); }
  @Get() list(@CurrentUser() me: AuthUser, @Query() p: PageDto) { return this.orders.list(me.id, p); }
  @Get(':number') one(@CurrentUser() me: AuthUser, @Param('number') number: string) { return this.orders.one(me.id, number); }
  /** A page to print or save as PDF. */
  @Get(':number/invoice') @Header('Content-Type', 'text/html; charset=utf-8')
  async invoice(@CurrentUser() me: AuthUser, @Param('number') number: string, @Query() q: LanguageDto) { return this.documents.invoice(await this.orders.need(me.id, number), q.language); }
  @Post(':number/cancel') @HttpCode(200) cancel(@CurrentUser() me: AuthUser, @Param('number') number: string) { return this.orders.cancelOrder(me.id, number); }
  @Post(':number/parcels/:id/cancel') @HttpCode(200)
  cancelParcel(@CurrentUser() me: AuthUser, @Param('number') number: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.orders.cancelParcel(me.id, number, id, dto.reason); }
  @Get(':number/parcels/:id/proof') proof(@CurrentUser() me: AuthUser, @Param('number') number: string, @Param('id', ParseUUIDPipe) id: string) { return this.orders.proof(me.id, number, id); }
}
