import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { PolicySlug } from '../enums/policies.enums.js';

type Texts = { en: string; si?: string; ta?: string };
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
