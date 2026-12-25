import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { PromoType } from '../enums/promo-type.enum.js';

/** ApePola pays for these, so they never reduce what the seller earns (PRO-01, 4.4). */
@Entity('promo_codes')
export class PromoCode {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('text') code: string;
  @Column('text') type: PromoType;
  @Column('numeric') value: string;
  @Column('numeric', { nullable: true }) minOrder: string | null;
  @Column('int', { nullable: true }) usageLimit: number | null;
  @Column('int', { nullable: true }) perUserLimit: number | null;
  @Column('timestamptz') startsAt: Date;
  @Column('timestamptz') endsAt: Date;
  @Column('boolean') isActive: boolean;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('promo_uses')
export class PromoUse {
  @PrimaryColumn('uuid') orderId: string;
  @Column('uuid') promoCodeId: string;
  @Column('uuid') userId: string;
}
