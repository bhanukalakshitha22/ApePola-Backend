import { Body, Controller, Get, HttpCode, Param, ParseEnumPipe, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public, RequireRoles } from '../../../common/decorators/index.js';
import { PageDto, ReasonDto } from '../../../common/dtos/page.dto.js';
import { ReplyDto, ReviewDto, ReviewFilterDto, ReviewListDto, ShopReviewsDto } from '../dtos/reviews.dto.js';
import { ReviewKind } from '../enums/reviews.enums.js';
import { ModerationService } from '../services/moderation.service.js';
import { ReviewsService } from '../services/reviews.service.js';

const Id = () => Param('id', ParseUUIDPipe);
const Kind = () => Param('kind', new ParseEnumPipe(ReviewKind));

@Public()
@Controller()
export class PublicReviewsController {
  constructor(private readonly reviews: ReviewsService) {}
  @Get('products/:slug/reviews') product(@Param('slug') slug: string, @Query() f: ReviewListDto) { return this.reviews.ofProduct(slug, f); }
  @Get('stores/:slug/reviews') store(@Param('slug') slug: string, @Query() f: ReviewListDto) { return this.reviews.ofStore(slug, f); }
}
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}
  @Get('me/reviews') mine(@CurrentUser() me: AuthUser, @Query() p: PageDto) { return this.reviews.mine(me.id, p); }
  @Get('me/reviews/to-write') toWrite(@CurrentUser() me: AuthUser) { return this.reviews.toWrite(me.id); }
  @Post('me/reviews') @HttpCode(204) write(@CurrentUser() me: AuthUser, @Body() dto: ReviewDto) { return this.reviews.write(me.id, dto); }
  @Get('seller/reviews') shop(@CurrentUser() me: AuthUser, @Query() p: ShopReviewsDto) { return this.reviews.ofMyShop(me.id, p); }
  @Post('seller/reviews/:id/reply') @HttpCode(204) reply(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: ReplyDto) { return this.reviews.reply(me.id, id, dto.text); }
  @Post('reviews/:kind/:id/report') @HttpCode(204) report(@CurrentUser() me: AuthUser, @Kind() kind: ReviewKind, @Id() id: string, @Body() dto: ReasonDto) { return this.reviews.report(me.id, kind, id, dto.reason); }
}
@RequireRoles('admin')
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly moderation: ModerationService) {}
  @Get() list(@Query() f: ReviewFilterDto) { return this.moderation.list(f); }
  @Post(':kind/:id/keep') @HttpCode(204) keep(@CurrentUser() me: AuthUser, @Kind() kind: ReviewKind, @Id() id: string, @Body() dto: ReasonDto) { return this.moderation.keep(me.id, kind, id, dto.reason); }
  @Post(':kind/:id/hide') @HttpCode(204) hide(@CurrentUser() me: AuthUser, @Kind() kind: ReviewKind, @Id() id: string, @Body() dto: ReasonDto) { return this.moderation.hide(me.id, kind, id, dto.reason); }
  @Post(':kind/:id/show') @HttpCode(204) show(@CurrentUser() me: AuthUser, @Kind() kind: ReviewKind, @Id() id: string, @Body() dto: ReasonDto) { return this.moderation.show(me.id, kind, id, dto.reason); }
}
