import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { AdminCommissionsController } from './controllers/admin-commissions.controller.js';
import { CommissionRate } from './models/commission-rate.model.js';
import { CommissionsRepository } from './repository/commissions.repository.js';
import { CommissionsService } from './services/commissions.service.js';

@Module({ imports: [TypeOrmModule.forFeature([CommissionRate]), StoresModule, AuditLogsModule], controllers: [AdminCommissionsController], providers: [CommissionsRepository, CommissionsService], exports: [CommissionsService] })
export class CommissionsModule {}
