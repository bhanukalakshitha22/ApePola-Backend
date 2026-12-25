import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { Frequency } from '../enums/requirements.enums.js';

/** Something that a business wants to buy (B2B-18). */
@Entity('buying_requirements')
export class BuyingRequirement {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') businessId: string;
  /** A main category. */
  @Column('uuid') categoryId: string;
  @Column('int') districtId: number;
  @Column('text') item: string;
  @Column('numeric') quantity: string;
  @Column('text') unit: string;
  @Column('text') frequency: Frequency;
  @Column('numeric', { nullable: true }) targetPrice: string | null;
  @Column('text', { nullable: true }) details: string | null;
  /** The last day. */
  @Column('date') closesOn: string;
  @Column('timestamptz', { nullable: true }) closedAt: Date | null;
  /** Empty until the worker told the suppliers. */
  @Column('timestamptz', { nullable: true }) matchedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
/** What happened between a requirement and one supplier. */
@Entity('requirement_matches')
export class RequirementMatch {
  @PrimaryColumn('uuid') requirementId: string;
  @PrimaryColumn('uuid') businessId: string;
  @Column('uuid', { nullable: true }) conversationId: string | null;
  @Column('timestamptz', { nullable: true }) notifiedAt: Date | null;
  @Column('timestamptz', { nullable: true }) notInterestedAt: Date | null;
}
