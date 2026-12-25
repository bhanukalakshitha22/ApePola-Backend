import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { OpeningHours } from './store.model.js';

@Entity('pickup_locations')
export class PickupLocation {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') storeId: string;
  @Column('int') districtId: number;
  @Column('text') name: string;
  @Column('text') address: string;
  @Column('jsonb', { nullable: true }) openingHours: OpeningHours | null;
  /** Old orders still need a removed place. */
  @Column('timestamptz', { nullable: true }) removedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
