import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public } from '../../../common/decorators/index.js';
import { CartLinesDto, QuantityDto, QuoteDto, VisitorQuoteDto } from '../dtos/cart.dto.js';
import { CartService } from '../services/cart.service.js';
import { QuoteService } from '../services/quote.service.js';

@Controller()
export class CartController {
  constructor(private readonly cart: CartService, private readonly quotes: QuoteService) {}
  /** A visitor's cart is kept in the browser. This gives its prices. */
  @Public() @Post('cart/quote') @HttpCode(200) visitor(@Body() dto: VisitorQuoteDto) { return this.quotes.quote(null, dto.items, dto); }

  @Get('me/cart') mine(@CurrentUser() me: AuthUser) { return this.cart.quote(me.id, {}); }
  /** The same cart with delivery charges and a promo code. Send its "version" with the order. */
  @Post('me/cart/quote') @HttpCode(200) quote(@CurrentUser() me: AuthUser, @Body() dto: QuoteDto) { return this.cart.quote(me.id, dto); }
  @Post('me/cart/merge') @HttpCode(204) merge(@CurrentUser() me: AuthUser, @Body() dto: CartLinesDto) { return this.cart.merge(me.id, dto.items); }
  @Put('me/cart/items/:variantId') @HttpCode(204) set(@CurrentUser() me: AuthUser, @Param('variantId', ParseUUIDPipe) id: string, @Body() dto: QuantityDto) { return this.cart.set(me.id, id, dto.quantity); }
  @Delete('me/cart/items/:variantId') @HttpCode(204) remove(@CurrentUser() me: AuthUser, @Param('variantId', ParseUUIDPipe) id: string) { return this.cart.remove(me.id, [id]); }
}
