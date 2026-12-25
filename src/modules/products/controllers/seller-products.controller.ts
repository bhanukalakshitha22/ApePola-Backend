import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser } from '../../../common/decorators/index.js';
import { PageDto } from '../../../common/dtos/page.dto.js';
import type { Upload } from '../../../services/storage/storage.service.js';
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

  /** Form data: "file". Then put the new photo ID in "images" of the product. */
  @Post(':id/images') @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 6 * 1024 * 1024, files: 1 } }))
  photo(@CurrentUser() me: AuthUser, @Id() id: string, @UploadedFile() file: Upload) { return this.products.addPhoto(me.id, id, file); }

  @Post(':id/submit') @HttpCode(200) submit(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.submit(me.id, id); }
  @Post(':id/take-back') @HttpCode(200) takeBack(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.takeBack(me.id, id); }
  @Post(':id/hide') @HttpCode(200) hide(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.hide(me.id, id); }
  @Post(':id/show') @HttpCode(200) show(@CurrentUser() me: AuthUser, @Id() id: string) { return this.products.show(me.id, id); }

  @Get(':id/stock') history(@CurrentUser() me: AuthUser, @Id() id: string, @Query() page: PageDto) { return this.products.stockHistory(me.id, id, page); }
  @Put(':id/stock/:optionId')
  setStock(@CurrentUser() me: AuthUser, @Id() id: string, @Param('optionId', ParseUUIDPipe) optionId: string, @Body() dto: SetStockDto) { return this.products.setStock(me.id, id, optionId, dto); }
}
