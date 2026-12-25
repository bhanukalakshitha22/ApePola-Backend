import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { BusinessReviewDto, ReplyDto, WholesaleFilterDto } from '../dtos/wholesale-orders.dto.js';
import { BusinessReviewsService } from '../services/business-reviews.service.js';
import { WholesaleOrdersService } from '../services/wholesale-orders.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('b2b')
export class WholesaleOrdersController {
  constructor(private readonly orders: WholesaleOrdersService, private readonly reviews: BusinessReviewsService) {}
  @Get('orders') list(@CurrentUser() me: AuthUser, @Query() f: WholesaleFilterDto) { return this.orders.list(me.id, f); }
  @Get('orders/:id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.one(me.id, id); }
  /** The supplier: in production, ready, dispatched. One step each time. */
  @Post('orders/:id/next') @HttpCode(200) next(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.next(me.id, id); }
  @Post('orders/:id/delivered') @HttpCode(200) delivered(@CurrentUser() me: AuthUser, @Id() id: string) { return this.orders.delivered(me.id, id); }
  @Post('orders/:id/review') @HttpCode(204) review(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: BusinessReviewDto) { return this.reviews.write(me.id, id, dto); }
  @Post('reviews/:id/reply') @HttpCode(204) reply(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReplyDto) { return this.reviews.reply(me.id, id, dto.text); }
  @Get('businesses/:id/reviews') about(@CurrentUser() me: AuthUser, @Id() id: string, @Query() p: PageDto) { return this.reviews.about(me.id, id, p); }
}
