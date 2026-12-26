import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { UploadDto } from '../../../common/files.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { CreateProductDto, SellerProductFilterDto, SetStockDto, UpdateProductDto } from '../dtos/products.dto.js';
import { ProductsService } from '../services/products.service.js';

const Id = () => Param('id', ParseUUIDPipe);

@Controller('seller/products')
export class SellerProductsController {
  constructor(private readonly products: ProductsService) {}
  @Get() list(@CurrentUser() me: AuthUser, @Query() filter: SellerProductFilterDto) { return this.products.list(me.id, filter); }
  @Get(':id') one(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.one(me.id, id); }
  /** Saves a draft. Then add photos, and send it with "submit". */
  @Post() create(@CurrentUser() me: AuthUser, @Body() dto: CreateProductDto) { return this.products.create(me.id, dto); }
  @Patch(':id') update(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: UpdateProductDto) { return this.products.update(me.id, id, dto); }
  @Delete(':id') @HttpCode(204) remove(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.remove(me.id, id); }

  /** Put the new photo ID in "images" of the product. */
  @Post(':id/images') photo(@CurrentUser() me: AuthUser, @Id() id: string, @Body() dto: UploadDto) { return this.products.addPhoto(me.id, id, dto.fileKey); }

  @Post(':id/submit') @HttpCode(200) submit(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.submit(me.id, id); }
  @Post(':id/take-back') @HttpCode(200) takeBack(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.takeBack(me.id, id); }
  @Post(':id/hide') @HttpCode(200) hide(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.hide(me.id, id); }
  @Post(':id/show') @HttpCode(200) show(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.show(me.id, id); }

  @Get(':id/stock') history(@CurrentUser() me: AuthUser, @Id() id: string, @Query() page: PageDto) { return this.products.stockHistory(me.id, id, page); }
  @Put(':id/stock/:optionId')
  setStock(@CurrentUser() me: AuthUser, @Id() id: string, @Param('optionId', ParseUUIDPipe) optionId: string, @Body() dto: SetStockDto) { return this.products.setStock(me.id, id, optionId, dto); }
}
