import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

/** The money of one delivered parcel. It waits until the return period is over (D3). */
@Entity('ledger_holds')
export class LedgerHold {
  @PrimaryColumn('uuid') suborderId: string;
  @Column('uuid') storeId: string;
  @Column('uuid') orderId: string;
  @Column('text') number: string;
  /** What the customer paid for the parcels before this one, for this one, and for all. It divides the payment fee (4.4). */
  @Column('numeric') paidBefore: string;
  @Column('numeric') paidPart: string;
  @Column('numeric') paidTotal: string;
  @Column('timestamptz') holdUntil: Date;
  @Column('timestamptz', { nullable: true }) endedAt: Date | null;
  @Column('timestamptz', { nullable: true }) releasedAt: Date | null;
}
export type EntryType = 'sale' | 'delivery' | 'commission' | 'fee' | 'payout' | 'payout_returned' | 'correction' | 'refund' | 'refund_delivery' | 'refund_commission';
/** One line of a statement. The database refuses every change (SET-04). */
@Entity('ledger_entries')
export class LedgerEntry {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') storeId: string;
  @Column('uuid', { nullable: true }) suborderId: string | null;
  @Column('uuid', { nullable: true }) payoutId: string | null;
  @Column('uuid', { nullable: true }) returnId: string | null;
  @Column('text') type: EntryType;
  @Column('numeric') amount: string;
  @Column('text') reference: string;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
@Entity('payouts')
export class Payout {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') storeId: string;
  @Column('uuid') bankAccountId: string;
  @Column('numeric') amount: string;
  @Column('text') status: 'requested' | 'processing' | 'paid' | 'rejected';
  @Column('text', { nullable: true }) reason: string | null;
  @Column('text', { nullable: true }) bankReference: string | null;
  @Column('uuid', { nullable: true }) handledBy: string | null;
  @Column('date') payBy: string;
  @CreateDateColumn({ type: 'timestamptz' }) requestedAt: Date;
  @Column('timestamptz', { nullable: true }) paidAt: Date | null;
}
