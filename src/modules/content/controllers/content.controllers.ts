import { Body, Controller, Delete, Get, Param, ParseEnumPipe, ParseUUIDPipe, Post, Put, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public, RequireRoles } from '../../../common/decorators/index.js';
import type { Upload } from '../../../services/storage/storage.service.js';
import { BannerDto, FeaturedDto, PolicyDto } from '../dtos/content.dto.js';
import { PolicySlug } from '../enums/content.enums.js';
import { ContentService } from '../services/content.service.js';

const Slug = () => Param('slug', new ParseEnumPipe(PolicySlug));
const Picture = () => UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }));

@Public()
@Controller()
export class ContentController {
  constructor(private readonly content: ContentService) {}
  @Get('home') home() { return this.content.home(); }
  @Get('pages/:slug') page(@Slug() slug: PolicySlug) { return this.content.page(slug); }
}
@RequireRoles('admin')
@Controller('admin')
export class AdminContentController {
  constructor(private readonly content: ContentService) {}
  @Get('banners') banners() { return this.content.banners(); }
  @Post('banners') @Picture() add(@CurrentUser() me: AuthUser, @Body() dto: BannerDto, @UploadedFile() file?: Upload) { return this.content.saveBanner(me.id, dto, file); }
  @Put('banners/:id') @Picture() change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BannerDto, @UploadedFile() file?: Upload) { return this.content.saveBanner(me.id, dto, file, id); }
  @Delete('banners/:id') remove(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.content.removeBanner(me.id, id); }
  @Get('featured-products') featured() { return this.content.featured(); }
  @Put('featured-products') setFeatured(@CurrentUser() me: AuthUser, @Body() dto: FeaturedDto) { return this.content.setFeatured(me.id, dto.productIds); }
  @Get('pages') pages() { return this.content.pages(); }
  @Get('pages/:slug/versions') versions(@Slug() slug: PolicySlug) { return this.content.versions(slug); }
  /** Publishes a new version. */
  @Put('pages/:slug') publish(@CurrentUser() me: AuthUser, @Slug() slug: PolicySlug, @Body() dto: PolicyDto) { return this.content.publish(me.id, slug, dto); }
}
