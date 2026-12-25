import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { WholesaleStatus } from '../enums/wholesale-orders.enums.js';

export type OrderItem = { name: string; quantity: number; unit: string; unitPrice: string };
/** A copy of the accepted quotation. No money goes through ApePola, and there is no commission (B2B-13, B2B-14). */
@Entity('wholesale_orders')
export class WholesaleOrder {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') quotationId: string;
  @Column('uuid') buyerId: string;
  @Column('uuid') supplierId: string;
  @Column('text') status: WholesaleStatus;
  @Column('jsonb') items: OrderItem[];
  @Column('numeric') deliveryCharge: string;
  @Column('numeric') total: string;
  @Column('int') productionDays: number;
  @Column('text') paymentTerms: string;
  @Column('text') deliveryTerms: string;
  @Column('text', { nullable: true }) notes: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('wholesale_order_events')
export class WholesaleOrderEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') orderId: string;
  @Column('uuid') userId: string;
  @Column('text') status: WholesaleStatus;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
/** Never mixed with the reviews of customers (REV-08). */
@Entity('business_reviews')
export class BusinessReview {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') orderId: string;
  @Column('uuid') byBusinessId: string;
  @Column('uuid') aboutBusinessId: string;
  @Column('int') rating: number;
  @Column('text', { nullable: true }) text: string | null;
  @Column('text', { nullable: true }) reply: string | null;
  @Column('timestamptz', { nullable: true }) repliedAt: Date | null;
  @Column('timestamptz', { nullable: true }) hiddenAt: Date | null;
  @Column('uuid', { nullable: true }) hiddenBy: string | null;
  @Column('text', { nullable: true }) hiddenReason: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
