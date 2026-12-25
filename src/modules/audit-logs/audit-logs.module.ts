import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsController } from './controllers/audit-logs.controller.js';
import { AuditLog } from './models/audit-log.model.js';
import { AuditLogsRepository } from './repository/audit-logs.repository.js';
import { AuditLogsService } from './services/audit-logs.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],
  controllers: [AuditLogsController],
  providers: [AuditLogsRepository, AuditLogsService],
  exports: [AuditLogsService],
})
export class AuditLogsModule {}
