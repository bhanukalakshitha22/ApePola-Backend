import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { BusinessType } from '../enums/b2b.enums.js';

/** What other businesses see, next to the name and the shop. */
@Entity('b2b_profiles')
export class B2bProfile {
  @PrimaryColumn('uuid') businessId: string;
  @Column('text') type: BusinessType;
  @Column('text', { nullable: true }) about: string | null;
}
/** For one of the seller's products, or for something sold only in wholesale. Then it has its own name and unit. */
@Entity('wholesale_offers')
export class WholesaleOffer {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') businessId: string;
  @Column('uuid', { nullable: true }) productId: string | null;
  @Column('text', { nullable: true }) name: string | null;
  @Column('text', { nullable: true }) unit: string | null;
  @Column('int') productionDays: number;
  @Column('int', { nullable: true }) monthlyCapacity: number | null;
  @Column('text', { nullable: true }) customisation: string | null;
  @Column('boolean') isHidden: boolean;
  @Column('timestamptz', { nullable: true }) removedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('wholesale_price_tiers')
export class WholesalePriceTier {
  @PrimaryColumn('uuid') offerId: string;
  @PrimaryColumn('int') minQty: number;
  @Column('numeric') unitPrice: string;
}
@Entity('business_blocks')
export class BusinessBlock {
  @PrimaryColumn('uuid') blockerId: string;
  @PrimaryColumn('uuid') blockedId: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
