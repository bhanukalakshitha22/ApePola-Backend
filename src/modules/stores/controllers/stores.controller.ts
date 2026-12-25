import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../../../common/decorators/index.js';
import { StoreFilterDto } from '../dtos/stores.dto.js';
import { StoresService } from '../services/stores.service.js';

@Public()
@Controller('stores')
export class StoresController {
  constructor(private readonly stores: StoresService) {}
  @Get() search(@Query() filter: StoreFilterDto) { return this.stores.search(filter); }
  @Get('qr/:code') qr(@Param('code') code: string) { return this.stores.byQr(code); }
  @Get(':slug') one(@Param('slug') slug: string) { return this.stores.bySlug(slug); }
}
