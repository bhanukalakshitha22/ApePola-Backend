import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AdminPromotionsController } from './controllers/admin-promotions.controller.js';
import { PromoCode, PromoUse } from './models/promotions.models.js';
import { PromotionsRepository } from './repository/promotions.repository.js';
import { PromotionsService } from './services/promotions.service.js';

@Module({ imports: [TypeOrmModule.forFeature([PromoCode, PromoUse]), AuditLogsModule], controllers: [AdminPromotionsController], providers: [PromotionsRepository, PromotionsService], exports: [PromotionsService] })
export class PromotionsModule {}
