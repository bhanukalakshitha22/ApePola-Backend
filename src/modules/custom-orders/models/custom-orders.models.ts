import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { DeliveryMethod } from '../../delivery/enums/delivery-method.enum.js';
import type { OfferStatus, RequestStatus } from '../enums/custom-orders.enums.js';

/** CUS-01 */
@Entity('custom_settings')
export class CustomSettings {
  @PrimaryColumn('uuid') productId: string;
  @Column('boolean') isEnabled: boolean;
  @Column('int') minQty: number;
  /** What can be changed, such as "Colour" or "Printed name". */
  @Column('text', { array: true }) options: string[];
  @Column('int') usualDays: number;
}
@Entity('custom_requests')
export class CustomRequest {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') productId: string;
  @Column('uuid') storeId: string;
  @Column('uuid') userId: string;
  @Column('int') quantity: number;
  @Column('text', { array: true }) options: string[];
  @Column('text') requirements: string;
  @Column('date') neededBy: string;
  /** A copy of the address, like in an order. The shop sees only the town until the order is paid. */
  @Column('int') districtId: number;
  @Column('text') receiverName: string;
  @Column('text') receiverPhone: string;
  @Column('text') addressLine: string;
  @Column('text') town: string;
  @Column('text') status: RequestStatus;
  @Column('uuid', { nullable: true }) orderId: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('custom_request_files')
export class CustomRequestFile {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') requestId: string;
  @Column('text') fileKey: string;
  @Column('text') name: string;
}
/** CUS-04. An offer never changes. A new one replaces it. */
@Entity('custom_offers')
export class CustomOffer {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') requestId: string;
  @Column('text') name: string;
  @Column('int') quantity: number;
  @Column('numeric') unitPrice: string;
  @Column('text') customization: string;
  @Column('int') preparationDays: number;
  @Column('text') deliveryMethod: DeliveryMethod;
  @Column('uuid', { nullable: true }) courierId: string | null;
  @Column('uuid', { nullable: true }) pickupLocationId: string | null;
  @Column('numeric') deliveryCharge: string;
  @Column('text', { nullable: true }) deliveryTime: string | null;
  @Column('text', { nullable: true }) note: string | null;
  /** The last day to accept and order, in Sri Lanka. */
  @Column('date') validUntil: string;
  @Column('text') status: OfferStatus;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('custom_request_events')
export class CustomRequestEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') requestId: string;
  @Column('uuid') userId: string;
  @Column('text') step: string;
  @Column('text', { nullable: true }) text: string | null;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
