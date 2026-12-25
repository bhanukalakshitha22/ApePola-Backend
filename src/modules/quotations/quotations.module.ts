import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { B2bModule } from '../b2b/b2b.module.js';
import { ChatModule } from '../chat/chat.module.js';
import { GeoModule } from '../geo/geo.module.js';
import { WholesaleOrdersModule } from '../wholesale-orders/wholesale-orders.module.js';
import { QuotationsController } from './controllers/quotations.controllers.js';
import { Inquiry, InquiryItem, Quotation, QuotationItem } from './models/quotations.models.js';
import { QuotationsRepository } from './repository/quotations.repository.js';
import { QuotationsService } from './services/quotations.service.js';

@Module({ imports: [TypeOrmModule.forFeature([Inquiry, InquiryItem, Quotation, QuotationItem]), B2bModule, ChatModule, WholesaleOrdersModule, GeoModule], controllers: [QuotationsController], providers: [QuotationsRepository, QuotationsService] })
export class QuotationsModule {}
