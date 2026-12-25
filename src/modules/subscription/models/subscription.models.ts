import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('subscription_plans')
export class SubscriptionPlan {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('text') name: 'standard' | 'business';
  /** Money comes from the database as text, so no cents are lost. */
  @Column('numeric') monthlyPrice: string;
  @Column('int') productLimit: number;
  @Column('boolean') hasB2b: boolean;
}
@Entity('subscriptions')
export class Subscription {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') businessId: string;
  @Column('uuid') planId: string;
  @Column('numeric') pricePaid: string;
  @Column('timestamptz') startsAt: Date;
  @Column('timestamptz', { nullable: true }) endsAt: Date | null;
  @Column('uuid', { nullable: true }) paymentId: string | null;
  @Column('timestamptz', { nullable: true }) remindedAt: Date | null;
  @Column('timestamptz', { nullable: true }) closedAt: Date | null;
}
