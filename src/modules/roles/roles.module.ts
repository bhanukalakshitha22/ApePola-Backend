import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AdminRolesController } from './controllers/admin-roles.controller.js';
import { UserRole } from './models/user-role.model.js';
import { RolesRepository } from './repository/roles.repository.js';
import { RolesService } from './services/roles.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserRole]), AuditLogsModule],
  controllers: [AdminRolesController],
  providers: [RolesRepository, RolesService],
  exports: [RolesService],
})
export class RolesModule {}
