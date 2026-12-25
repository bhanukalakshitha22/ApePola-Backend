import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { ChangeCategoryDto, NewCategoryDto } from '../dtos/taxonomy.dto.js';
import { TaxonomyService } from '../services/taxonomy.service.js';

@RequireRoles('admin')
@Controller('admin/categories')
export class AdminCategoriesController {
  constructor(private readonly taxonomy: TaxonomyService) {}
  /** Also the restricted ones. */
  @Get() list() { return this.taxonomy.all(); }
  @Post() add(@CurrentUser() me: AuthUser, @Body() dto: NewCategoryDto) { return this.taxonomy.add(me.id, dto); }
  @Patch(':id') change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeCategoryDto) { return this.taxonomy.change(me.id, id, dto); }
}
