import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { PayMethod, PaymentStatus, RefundStatus, SlipStatus } from '../enums/payments.enums.js';

/** For an order, or for one month of the Business plan. */
@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** PayHere knows the payment by this number. The database gives it. */
  @Column({ type: 'text', insert: false }) reference: string;
  @Column('uuid', { nullable: true }) orderId: string | null;
  @Column('uuid', { nullable: true }) businessId: string | null;
  @Column('uuid') userId: string;
  @Column('text') method: PayMethod;
  @Column('text') status: PaymentStatus;
  @Column('numeric') amount: string;
  /** The customer paid a second time by mistake. It is given back. */
  @Column('boolean', { default: false }) isExtra: boolean;
  @Column('text', { nullable: true }) gatewayRef: string | null;
  @Column('text', { nullable: true }) gatewayMethod: string | null;
  /** The real fee, read from PayHere (SET-08). Empty until it is known. */
  @Column('numeric', { nullable: true }) gatewayFee: string | null;
  @Column('timestamptz', { nullable: true }) paidAt: Date | null;
  @Column('timestamptz', { nullable: true }) checkedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('bank_slips')
export class BankSlip {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') paymentId: string;
  @Column('text') fileKey: string;
  @Column('text', { nullable: true }) bankReference: string | null;
  @Column('text') status: SlipStatus;
  @Column('text', { nullable: true }) reason: string | null;
  @Column('uuid', { nullable: true }) reviewedBy: string | null;
  @Column('timestamptz', { nullable: true }) reviewedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
export type BankDetails = { bank: string; branch: string; accountName: string; accountNumber: string };
@Entity('refunds')
export class Refund {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') paymentId: string;
  @Column('uuid', { nullable: true }) suborderId: string | null;
  @Column('uuid') userId: string;
  @Column('numeric') amount: string;
  @Column('text') reason: string;
  @Column('text') method: 'payhere' | 'bank';
  @Column('text') status: RefundStatus;
  /** What PayHere answered when it did not work. Only for staff. */
  @Column('text', { nullable: true }) problem: string | null;
  @Column('jsonb', { nullable: true }) bankAccount: BankDetails | null;
  @Column('text', { nullable: true }) reference: string | null;
  @Column('uuid', { nullable: true }) handledBy: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @Column('timestamptz', { nullable: true }) paidAt: Date | null;
}
