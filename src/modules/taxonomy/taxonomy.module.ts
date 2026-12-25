import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AdminCategoriesController } from './controllers/admin-categories.controller.js';
import { CategoriesController } from './controllers/categories.controller.js';
import { Category } from './models/category.model.js';
import { CategoriesRepository } from './repository/categories.repository.js';
import { TaxonomyService } from './services/taxonomy.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Category]), AuditLogsModule],
  controllers: [CategoriesController, AdminCategoriesController],
  providers: [CategoriesRepository, TaxonomyService],
  exports: [TaxonomyService],
})
export class TaxonomyModule {}
