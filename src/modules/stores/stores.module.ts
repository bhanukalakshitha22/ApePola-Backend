import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GeoModule } from '../geo/geo.module.js';
import { StoresController } from './controllers/stores.controller.js';
import { PickupLocation } from './models/pickup-location.model.js';
import { Store } from './models/store.model.js';
import { StoresRepository } from './repository/stores.repository.js';
import { StoresService } from './services/stores.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Store, PickupLocation]), GeoModule],
  controllers: [StoresController],
  providers: [StoresRepository, StoresService],
  exports: [StoresService],
})
export class StoresModule {}
