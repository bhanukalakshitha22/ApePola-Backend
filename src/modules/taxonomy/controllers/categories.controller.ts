import { Controller, Get } from '@nestjs/common';
import { Public } from '../../../common/decorators/index.js';
import { TaxonomyService } from '../services/taxonomy.service.js';

@Public()
@Controller('categories')
export class CategoriesController {
  constructor(private readonly taxonomy: TaxonomyService) {}
  @Get() tree() { return this.taxonomy.tree(); }
}
