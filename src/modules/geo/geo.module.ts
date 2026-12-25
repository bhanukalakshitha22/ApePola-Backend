import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AdminGeoController } from './controllers/admin-geo.controller.js';
import { GeoController } from './controllers/geo.controller.js';
import { District, Province, Town } from './models/geo.models.js';
import { GeoRepository } from './repository/geo.repository.js';
import { GeoService } from './services/geo.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Province, District, Town]), AuditLogsModule],
  controllers: [GeoController, AdminGeoController],
  providers: [GeoRepository, GeoService],
  exports: [GeoService],
})
export class GeoModule {}
