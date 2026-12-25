import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Badge } from '../enums/badge.enum.js';

export type Texts = { en?: string; si?: string; ta?: string };
/** Opening and closing time for each day, for example { mon: ["08:00", "17:00"] }. A missing day is closed. */
export type OpeningHours = Partial<Record<'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun', [string, string]>>;

@Entity('stores')
export class Store {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') businessId: string;
  @Column('int') districtId: number;
  /** Customers can filter by town (SRC-02). */
  @Column('int', { nullable: true }) townId: number | null;
  /** Both are set once, at the first approval, and never change (STO-02, SEL-14). */
  @Column('text', { nullable: true }) slug: string | null;
  @Column('text', { nullable: true }) qrCode: string | null;
  @Column('text') name: string;
  @Column('jsonb') description: Texts;
  @Column('text', { nullable: true }) logoKey: string | null;
  @Column('text', { nullable: true }) coverKey: string | null;
  @Column('jsonb', { nullable: true }) openingHours: OpeningHours | null;
  /** Can customers see it? Only the sellers module changes this and the badge. */
  @Column('boolean', { default: false }) isActive: boolean;
  @Column('text', { default: 'none' }) badge: Badge;
  /** Closed for a while by the seller (STO-03). */
  @Column('boolean', { default: false }) isClosed: boolean;
  /** Visible reviews. Only `addRating` changes these two. */
  @Column({ type: 'int', insert: false, update: false }) reviewCount: number;
  @Column({ type: 'int', insert: false, update: false }) reviewStars: number;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
