import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { B2bModule } from '../b2b/b2b.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { ProductsModule } from '../products/products.module.js';
import { SellersModule } from '../sellers/sellers.module.js';
import { BusinessReportsController, ChatController } from './controllers/chat.controllers.js';
import { ChatGateway } from './controllers/chat.gateway.js';
import { BusinessReport, Conversation, Message, MessageFile } from './models/chat.models.js';
import { ChatRepository } from './repository/chat.repository.js';
import { ReportsRepository } from './repository/reports.repository.js';
import { ChatService } from './services/chat.service.js';
import { ReportsService } from './services/reports.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Conversation, Message, MessageFile, BusinessReport]), B2bModule, AuthModule, SellersModule, ProductsModule, NotificationsModule, AuditLogsModule],
  controllers: [ChatController, BusinessReportsController], providers: [ChatRepository, ReportsRepository, ChatGateway, ChatService, ReportsService], exports: [ChatService],
})
export class ChatModule {}
