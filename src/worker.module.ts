import { Module } from '@nestjs/common';
import { AuthWorkerModule } from './modules/auth/auth.worker.module.js';
import { BuyingRequirementsWorkerModule } from './modules/buying-requirements/buying-requirements.worker.module.js';
import { CheckoutWorkerModule } from './modules/checkout/checkout.worker.module.js';
import { NotificationsWorkerModule } from './modules/notifications/notifications.worker.module.js';
import { OrdersWorkerModule } from './modules/orders/orders.worker.module.js';
import { ProductsWorkerModule } from './modules/products/products.worker.module.js';
import { ReturnsWorkerModule } from './modules/returns/returns.worker.module.js';
import { SettlementsWorkerModule } from './modules/settlements/settlements.worker.module.js';
import { UploadsWorkerModule } from './modules/uploads/uploads.worker.module.js';
import { ServicesModule } from './services/services.module.js';

/** The worker: the background jobs of the modules. Add each new "*.worker.module" here. */
@Module({ imports: [ServicesModule, AuthWorkerModule, NotificationsWorkerModule, ProductsWorkerModule, OrdersWorkerModule, SettlementsWorkerModule, CheckoutWorkerModule, BuyingRequirementsWorkerModule, ReturnsWorkerModule, UploadsWorkerModule] })
export class WorkerModule {}
