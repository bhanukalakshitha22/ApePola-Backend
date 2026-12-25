import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { AdminUsersController } from './controllers/admin-users.controller.js';
import { MeController } from './controllers/me.controller.js';
import { Address } from './models/address.model.js';
import { User } from './models/user.model.js';
import { AddressesRepository } from './repository/addresses.repository.js';
import { UsersRepository } from './repository/users.repository.js';
import { AddressesService } from './services/addresses.service.js';
import { UsersService } from './services/users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User, Address]), GeoModule, RolesModule, AuditLogsModule],
  controllers: [MeController, AdminUsersController],
  providers: [UsersRepository, AddressesRepository, UsersService, AddressesService],
  exports: [UsersService, AddressesService],
})
export class UsersModule {}
