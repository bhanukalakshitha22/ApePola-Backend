import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public } from '../../../common/decorators/index.js';
import { CatalogFilterDto } from '../dtos/catalog.dto.js';
import { CatalogService } from '../services/catalog.service.js';

@Public()
@Controller('products')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}
  @Get() search(@Query() filter: CatalogFilterDto) { return this.catalog.search(filter); }
  @Get('areas') areas() { return this.catalog.areas(); }
  @Get(':slug') one(@Param('slug') slug: string) { return this.catalog.bySlug(slug); }
  @Get(':slug/related') related(@Param('slug') slug: string) { return this.catalog.related(slug); }
}

@Controller('me/favourites')
export class FavouritesController {
  constructor(private readonly catalog: CatalogService) {}
  @Get() list(@CurrentUser() me: AuthUser) { return this.catalog.favourites(me.id); }
  @Put(':productId') @HttpCode(204) add(@CurrentUser() me: AuthUser, @Param('productId', ParseUUIDPipe) id: string) { return this.catalog.addFavourite(me.id, id); }
  @Delete(':productId') @HttpCode(204) remove(@CurrentUser() me: AuthUser, @Param('productId', ParseUUIDPipe) id: string) { return this.catalog.removeFavourite(me.id, id); }
}
