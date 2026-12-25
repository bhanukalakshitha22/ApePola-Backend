import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { QuotationStatus } from '../enums/quotations.enums.js';

@Entity('inquiries')
export class Inquiry {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') conversationId: string;
  @Column('text', { nullable: true }) customisation: string | null;
  @Column('date', { nullable: true }) neededBy: string | null;
  @Column('int') deliveryDistrictId: number;
  @Column('text', { nullable: true }) notes: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('inquiry_items')
export class InquiryItem {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') inquiryId: string;
  @Column('int') position: number;
  @Column('uuid', { nullable: true }) offerId: string | null;
  @Column('text') name: string;
  @Column('numeric') quantity: string;
  @Column('text') unit: string;
  @Column('numeric', { nullable: true }) targetPrice: string | null;
}
/** Never changed after it is sent. A new one replaces it (B2B-12). */
@Entity('quotations')
export class Quotation {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') conversationId: string;
  @Column('uuid', { nullable: true }) inquiryId: string | null;
  @Column('numeric') deliveryCharge: string;
  @Column('numeric') total: string;
  @Column('int') productionDays: number;
  @Column('text') paymentTerms: string;
  @Column('text') deliveryTerms: string;
  @Column('text', { nullable: true }) notes: string | null;
  /** The last day to accept it. */
  @Column('date') validUntil: string;
  @Column('text') status: QuotationStatus;
  @Column('text', { nullable: true }) answer: string | null;
  @Column('timestamptz', { nullable: true }) answeredAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('quotation_items')
export class QuotationItem {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') quotationId: string;
  @Column('int') position: number;
  @Column('uuid', { nullable: true }) offerId: string | null;
  @Column('text') name: string;
  @Column('numeric') quantity: string;
  @Column('text') unit: string;
  @Column('numeric') unitPrice: string;
}
