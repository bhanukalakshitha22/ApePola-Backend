import { Column, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';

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
