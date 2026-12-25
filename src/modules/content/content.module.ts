import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { ProductsModule } from '../products/products.module.js';
import { AdminContentController, ContentController } from './controllers/content.controllers.js';
import { Banner, FeaturedProduct, PolicyPage } from './models/content.models.js';
import { ContentRepository } from './repository/content.repository.js';
import { ContentService } from './services/content.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Banner, FeaturedProduct, PolicyPage]), ProductsModule, AuditLogsModule],
  controllers: [ContentController, AdminContentController],
  providers: [ContentRepository, ContentService],
})
export class ContentModule {}
