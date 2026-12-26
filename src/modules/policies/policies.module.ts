import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AdminPoliciesController, PoliciesController } from './controllers/policies.controllers.js';
import { PolicyPage } from './models/policies.models.js';
import { PoliciesRepository } from './repository/policies.repository.js';
import { PoliciesService } from './services/policies.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([PolicyPage]), AuditLogsModule],
  controllers: [PoliciesController, AdminPoliciesController],
  providers: [PoliciesRepository, PoliciesService],
  exports: [PoliciesService],
})
export class PoliciesModule {}
