import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { SettlementsModule } from '../settlements/settlements.module.js';
import { UsersModule } from '../users/users.module.js';
import { AdminTicketsController, MyTicketsController } from './controllers/support.controllers.js';
import { SupportTicket, TicketFile, TicketMessage } from './models/support.models.js';
import { SupportRepository } from './repository/support.repository.js';
import { SupportService } from './services/support.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([SupportTicket, TicketMessage, TicketFile]), OrdersModule, SettlementsModule, UsersModule, RolesModule, NotificationsModule, AuditLogsModule],
  controllers: [MyTicketsController, AdminTicketsController],
  providers: [SupportRepository, SupportService],
})
export class SupportModule {}
