import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { env } from '../../config/env.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './controllers/auth.controller.js';
import { Session } from './models/session.model.js';
import { VerificationCode } from './models/verification-code.model.js';
import { CodesRepository } from './repository/codes.repository.js';
import { SessionsRepository } from './repository/sessions.repository.js';
import { AuthService } from './services/auth.service.js';
import { CodesService } from './services/codes.service.js';
import { SessionsService } from './services/sessions.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([VerificationCode, Session]),
    JwtModule.register({ secret: env.JWT_SECRET, signOptions: { expiresIn: '15m', algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } }),
    UsersModule, RolesModule, NotificationsModule,
  ],
  controllers: [AuthController],
  providers: [CodesRepository, SessionsRepository, CodesService, SessionsService, AuthService],
  exports: [AuthService, CodesService, SessionsService, CodesRepository, SessionsRepository],
})
export class AuthModule {}
