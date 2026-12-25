import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { ApplicationStatus, BusinessKind, CheckStatus, DocumentType } from '../enums/sellers.enums.js';

/** A seller, or a buyer such as a hotel. A buyer has no row in "stores". */
@Entity('businesses')
export class Business {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') ownerUserId: string;
  @Column('int') districtId: number;
  @Column('text') kind: BusinessKind;
  @Column('text') name: string;
  /** As written on the NIC. */
  @Column('text') ownerName: string;
  @Column('text') nicNumber: string;
  @Column('text', { nullable: true }) brNumber: string | null;
  @Column('text') status: ApplicationStatus;
  @Column('text', { nullable: true }) statusReason: string | null;
  @Column('text', { nullable: true }) termsVersion: string | null;
  @Column('timestamptz', { nullable: true }) termsAcceptedAt: Date | null;
  @Column('timestamptz', { nullable: true }) submittedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('business_documents')
export class BusinessDocument {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') businessId: string;
  @Column('text') type: DocumentType;
  @Column('text') fileKey: string;
  @Column('text') status: CheckStatus;
  @Column('text', { nullable: true }) reason: string | null;
  @Column('uuid', { nullable: true }) reviewedBy: string | null;
  @Column('timestamptz', { nullable: true }) reviewedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('bank_accounts')
export class BankAccount {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') businessId: string;
  @Column('text') bank: string;
  @Column('text') branch: string;
  @Column('text') accountName: string;
  @Column('text') accountNumber: string;
  @Column('text') status: CheckStatus | 'replaced';
  @Column('text', { nullable: true }) reason: string | null;
  @Column('uuid', { nullable: true }) approvedBy: string | null;
  @Column('timestamptz', { nullable: true }) approvedAt: Date | null;
  /** Payouts go only here. */
  @Column('boolean', { default: false }) isActive: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('business_categories')
export class BusinessCategory {
  @PrimaryColumn('uuid') businessId: string;
  @PrimaryColumn('uuid') categoryId: string;
}
