import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { PolicySlug } from '../enums/content.enums.js';

type Texts = { en: string; si?: string; ta?: string };
@Entity('banners')
export class Banner {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('jsonb') title: Texts;
  @Column('text') imageKey: string;
  @Column('text', { nullable: true }) link: string | null;
  @Column('int') position: number;
  @Column('timestamptz') startsAt: Date;
  @Column('timestamptz', { nullable: true }) endsAt: Date | null;
  @Column('boolean') isActive: boolean;
}
@Entity('featured_products')
export class FeaturedProduct {
  @PrimaryColumn('uuid') productId: string;
  @Column('int') position: number;
}
/** Every change is a new version, so we always know what a person accepted. */
@Entity('policy_pages')
export class PolicyPage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('text') slug: PolicySlug;
  @Column('int') version: number;
  @Column('jsonb') title: Texts;
  @Column('jsonb') content: Texts;
  @Column('uuid') publishedBy: string;
  @CreateDateColumn({ type: 'timestamptz' }) publishedAt: Date;
}
