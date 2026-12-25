import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { ClaimStatus, Fault, ReturnOutcome, ReturnReason, ReturnStatus } from '../enums/returns.enums.js';

@Entity('return_requests')
export class ReturnRequest {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') suborderId: string;
  @Column('uuid') orderItemId: string;
  @Column('uuid') userId: string;
  @Column('uuid') storeId: string;
  @Column('int') quantity: number;
  @Column('text') reason: ReturnReason;
  @Column('text') description: string;
  @Column('text', { default: 'requested' }) status: ReturnStatus;
  /** What was decided. The last word when the return is closed. */
  @Column('text', { nullable: true }) outcome: ReturnOutcome | null;
  /** The customer must give the product back first. */
  @Column('boolean', { default: false }) sendBack: boolean;
  /** The shop offered only a part of the money, so the customer must agree. */
  @Column('boolean', { default: false }) needsAgreement: boolean;
  @Column('text', { nullable: true }) fault: Fault | null;
  /** Money for the customer, for the products and for the delivery. */
  @Column('numeric', { default: 0 }) amount: string;
  @Column('numeric', { default: 0 }) deliveryAmount: string;
  @Column('boolean', { default: false }) withDelivery: boolean;
  /** The part of the sale that the seller gives back. It is more than `amount` when ApePola gave a discount (PRO-01). */
  @Column('numeric', { default: 0 }) sellerProducts: string;
  @Column('uuid', { nullable: true }) refundId: string | null;
  @Column('timestamptz') answerBy: Date;
  @Column('timestamptz', { nullable: true }) answeredAt: Date | null;
  /** Support must decide since then (RET-02). */
  @Column('timestamptz', { nullable: true }) supportSince: Date | null;
  @Column('timestamptz', { nullable: true }) replacementSentAt: Date | null;
  @Column('timestamptz', { nullable: true }) closedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('return_files')
export class ReturnFile {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') returnId: string;
  @Column('boolean') bySeller: boolean;
  @Column('text') fileKey: string;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
@Entity('return_events')
export class ReturnEvent {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') returnId: string;
  @Column('uuid', { nullable: true }) userId: string | null;
  @Column('text') byWhom: 'customer' | 'seller' | 'staff' | 'system';
  @Column('text') step: string;
  @Column('text', { nullable: true }) text: string | null;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
/** The seller claims the money from the courier, and it goes to ApePola (RET-08). */
@Entity('courier_claims')
export class CourierClaim {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') returnId: string;
  @Column('uuid', { nullable: true }) courierId: string | null;
  @Column('numeric') claimedAmount: string;
  @Column('numeric', { nullable: true }) receivedAmount: string | null;
  @Column('text', { nullable: true }) reference: string | null;
  @Column('text', { default: 'open' }) status: ClaimStatus;
  @Column('text', { nullable: true }) note: string | null;
  @Column('uuid', { nullable: true }) handledBy: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @Column('timestamptz', { nullable: true }) closedAt: Date | null;
}
