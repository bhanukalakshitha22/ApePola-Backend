import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

/** One for each product of a delivered parcel (REV-01). The stars and the words never change. */
@Entity('product_reviews')
export class ProductReview {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') suborderId: string;
  @Column('uuid') productId: string;
  @Column('uuid') storeId: string;
  @Column('uuid') userId: string;
  @Column('int') rating: number;
  @Column('text', { nullable: true }) text: string | null;
  @Column('text', { nullable: true }) reply: string | null;
  @Column('timestamptz', { nullable: true }) repliedAt: Date | null;
  @Column('timestamptz', { nullable: true }) hiddenAt: Date | null;
  @Column('uuid', { nullable: true }) hiddenBy: string | null;
  @Column('text', { nullable: true }) hiddenReason: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('review_reports')
export class ReviewReport {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid', { nullable: true }) productReviewId: string | null;
  @Column('uuid', { nullable: true }) businessReviewId: string | null;
  @Column('uuid') userId: string;
  @Column('text') reason: string;
  @Column('timestamptz', { nullable: true }) resolvedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
