import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** Without a store it is the normal rate. With a store it is a special rate for that seller (SET-02). */
@Entity('commission_rates')
export class CommissionRate {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { nullable: true }) storeId: string | null;
  @Column('numeric') orderLimit: string;
  @Column('numeric') rateUpToLimit: string;
  @Column('numeric') rateAboveLimit: string;
  @Column('timestamptz') startsAt: Date;
  @Column('timestamptz', { nullable: true }) endsAt: Date | null;
}
