import { Module } from '@nestjs/common';
import { UploadsController } from './controllers/uploads.controller.js';

@Module({ controllers: [UploadsController] })
export class UploadsModule {}
