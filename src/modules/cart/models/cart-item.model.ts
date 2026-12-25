import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

@Entity('cart_items')
export class CartItem {
  @PrimaryColumn('uuid') userId: string;
  @PrimaryColumn('uuid') variantId: string;
  @Column('int') quantity: number;
  @CreateDateColumn({ type: 'timestamptz' }) addedAt: Date;
}
