import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RolesModule } from '../roles/roles.module.js';
import { UsersModule } from '../users/users.module.js';
import { NotificationsController } from './controllers/notifications.controller.js';
import { Notification } from './models/notification.model.js';
import { NotificationsRepository } from './repository/notifications.repository.js';
import { MESSAGES, MessageQueueService } from './services/message-queue.service.js';
import { NotificationsService } from './services/notifications.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Notification]), BullModule.registerQueue({ name: MESSAGES }), UsersModule, RolesModule],
  controllers: [NotificationsController],
  providers: [NotificationsRepository, MessageQueueService, NotificationsService],
  exports: [NotificationsService, MessageQueueService, NotificationsRepository],
})
export class NotificationsModule {}
