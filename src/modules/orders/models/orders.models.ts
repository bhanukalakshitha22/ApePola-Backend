import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { DeliveryMethod } from '../../delivery/enums/delivery-method.enum.js';
import type { PaymentMethod, ProofType, SuborderStatus } from '../enums/orders.enums.js';

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** The database gives the number. */
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') requestKey: string;
  @Column('uuid') userId: string;
  @Column('uuid', { nullable: true }) promoCodeId: string | null;
  @Column('int', { nullable: true }) districtId: number | null;
  @Column('text', { nullable: true }) receiverName: string | null;
  @Column('text', { nullable: true }) receiverPhone: string | null;
  @Column('text', { nullable: true }) addressLine: string | null;
  @Column('text', { nullable: true }) town: string | null;
  @Column('text', { nullable: true }) note: string | null;
  @Column('numeric') productsTotal: string;
  @Column('numeric') deliveryTotal: string;
  @Column('numeric') discount: string;
  @Column('numeric') total: string;
  @Column('text') paymentMethod: PaymentMethod;
  /** Empty when the time does not count any more: paid, cancelled, or a slip is being checked. */
  @Column('timestamptz', { nullable: true }) payBefore: Date | null;
  @Column('timestamptz', { nullable: true }) paidAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('order_gifts')
export class OrderGift {
  @PrimaryColumn('uuid') orderId: string;
  @Column('text', { nullable: true }) message: string | null;
  @Column('boolean') hidePrices: boolean;
}
@Entity('suborders')
export class Suborder {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('text') number: string;
  @Column('uuid') orderId: string;
  @Column('uuid') storeId: string;
  @Column('text') status: SuborderStatus;
  @Column('numeric') productsTotal: string;
  @Column('numeric') productsDiscount: string;
  @Column('numeric') deliveryCharge: string;
  @Column('numeric') deliveryDiscount: string;
  @Column('numeric') commissionRate: string;
  @Column('numeric') commission: string;
  @Column('date') readyBy: string;
  @Column('timestamptz', { nullable: true }) placedAt: Date | null;
  @Column('timestamptz', { nullable: true }) deliveredAt: Date | null;
  @Column('timestamptz', { nullable: true }) returnUntil: Date | null;
  @Column('timestamptz', { nullable: true }) cancelRequestedAt: Date | null;
  @Column('text', { nullable: true }) cancelRequestReason: string | null;
  /** The return period does not end while a return is open. */
  @Column('int', { default: 0 }) openReturns: number;
  /** Only for a custom order: the seller agreed already, and prepares it in this many days after the payment (CUS-06). */
  @Column('int', { nullable: true }) prepareDays: number | null;
  /** What the customer must get back after a cancellation. Finance pays it (RET-05). */
  @Column('numeric', { nullable: true }) refundDue: string | null;
}
@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') suborderId: string;
  @Column('uuid') productId: string;
  @Column('uuid') variantId: string;
  /** Saved in every language, so later changes by the seller do not change old orders. */
  @Column('jsonb') productName: Record<string, string>;
  @Column('text', { nullable: true }) optionName: string | null;
  @Column('text') unit: string;
  @Column('int') quantity: number;
  @Column('numeric') normalPrice: string;
  @Column('numeric') unitPrice: string;
  @Column('numeric') lineTotal: string;
  @Column('boolean') holdsStock: boolean;
  @Column('boolean') isFresh: boolean;
}
@Entity('deliveries')
export class Delivery {
  @PrimaryColumn('uuid') suborderId: string;
  @Column('text') method: DeliveryMethod;
  @Column('uuid', { nullable: true }) courierId: string | null;
  @Column('uuid', { nullable: true }) pickupLocationId: string | null;
  @Column('text', { nullable: true }) timeText: string | null;
  @Column('text', { nullable: true }) trackingNumber: string | null;
  /** Only the customer sees it (DEL-06, DEL-07). */
  @Column('text') code: string;
  @Column('int', { default: 0 }) failedAttempts: number;
  @Column('timestamptz', { nullable: true }) readyAt: Date | null;
  @Column('text', { nullable: true }) proofType: ProofType | null;
  @Column('text', { nullable: true }) proofFileKey: string | null;
  @Column('text', { nullable: true }) receivedBy: string | null;
}
@Entity('suborder_events')
export class SuborderEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') suborderId: string;
  @Column('uuid', { nullable: true }) userId: string | null;
  @Column('text') status: SuborderStatus;
  @Column('text', { nullable: true }) reason: string | null;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
