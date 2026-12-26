import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public, RequireRoles } from '../../../common/decorators/index.js';
import { BannerDto, FeaturedDto } from '../dtos/content.dto.js';
import { ContentService } from '../services/content.service.js';

@Public()
@Controller()
export class ContentController {
  constructor(private readonly content: ContentService) {}
  @Get('home') home() { return this.content.home(); }
}
@RequireRoles('admin')
@Controller('admin')
export class AdminContentController {
  constructor(private readonly content: ContentService) {}
  @Get('banners') banners() { return this.content.banners(); }
  @Post('banners') add(@CurrentUser() me: AuthUser, @Body() dto: BannerDto) { return this.content.saveBanner(me.id, dto); }
  @Put('banners/:id') change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BannerDto) { return this.content.saveBanner(me.id, dto, id); }
  @Delete('banners/:id') remove(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.content.removeBanner(me.id, id); }
  @Get('featured-products') featured() { return this.content.featured(); }
  @Put('featured-products') setFeatured(@CurrentUser() me: AuthUser, @Body() dto: FeaturedDto) { return this.content.setFeatured(me.id, dto.productIds); }
}
