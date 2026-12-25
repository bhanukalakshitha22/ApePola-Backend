import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn } from 'typeorm';
import type { AvailabilityType, ChangeStatus, ProductStatus } from '../enums/products.enums.js';

export type Lang = 'en' | 'si' | 'ta';
export type ProductTexts = Partial<Record<Lang, { name: string; description: string }>>;
/** The parts an administrator checks (PRD-18). `images` are photo IDs in the order customers see them. */
export type Content = { texts: ProductTexts; categoryId: string; images: string[] };

@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** The short ID in the web address. */
  @Column({ type: 'int', insert: false, update: false }) number: number;
  @Column('uuid') storeId: string;
  @Column('uuid') categoryId: string;
  /** Set once, at the first approval, and never changes (PRD-19). */
  @Column('text', { nullable: true }) slug: string | null;
  @Column('text') unit: string;
  @Column('numeric') price: string;
  @Column('numeric', { nullable: true }) discountPrice: string | null;
  @Column('int') minQty: number;
  @Column('int') maxQty: number;
  /** What the options are, such as "Size". */
  @Column('text', { nullable: true }) optionName: string | null;
  @Column('boolean') tiersEnabled: boolean;
  @Column('text') status: ProductStatus;
  @Column('text', { nullable: true }) statusReason: string | null;
  @Column('text', { nullable: true }) ingredients: string | null;
  @Column('text', { nullable: true }) shelfLife: string | null;
  /** All names and descriptions in small letters, so a search reads one place (SRC-01). */
  @Column('text', { default: '', select: false }) searchText: string;
  @Column('timestamptz', { nullable: true }) publishedAt: Date | null;
  /** A removed product stays in the database, because past orders need it (PRD-01). */
  @Column('timestamptz', { nullable: true }) removedAt: Date | null;
  /** Visible reviews. Only `addRating` changes these two. */
  @Column({ type: 'int', insert: false, update: false }) reviewCount: number;
  @Column({ type: 'int', insert: false, update: false }) reviewStars: number;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('product_translations')
export class ProductTranslation {
  @PrimaryColumn('uuid') productId: string;
  @PrimaryColumn('text') language: Lang;
  @Column('text') name: string;
  @Column('text') description: string;
}
@Entity('product_images')
export class ProductImage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') productId: string;
  @Column('text') fileKey: string;
  /** Empty: uploaded, but customers do not see it. */
  @Column('int', { nullable: true }) position: number | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('product_changes')
export class ProductChange {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') productId: string;
  @Column('text') kind: 'new' | 'edit';
  @Column('uuid') categoryId: string;
  @Column('jsonb') newValues: Omit<Content, 'categoryId'>;
  @Column('text', { default: 'waiting' }) status: ChangeStatus;
  @Column('text', { nullable: true }) reason: string | null;
  @Column('uuid', { nullable: true }) reviewedBy: string | null;
  @Column('timestamptz', { nullable: true }) reviewedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
/** A size or colour. A product without options has one variant without a name. It holds the stock. */
@Entity('product_variants')
export class ProductVariant {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') productId: string;
  @Column('text', { nullable: true }) name: string | null;
  @Column('numeric', { nullable: true }) price: string | null;
  @Column('int') stock: number;
  /** Held by customers who are paying now (4.3). Free to buy = stock - reserved. */
  @Column('int', { default: 0 }) reserved: number;
  @Column('int') lowStockLevel: number;
  @Column('int') position: number;
  @Column('timestamptz', { nullable: true }) removedAt: Date | null;
}
@Entity('stock_movements')
export class StockMovement {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') variantId: string;
  @Column('uuid', { nullable: true }) userId: string | null;
  @Column('uuid', { nullable: true }) suborderId: string | null;
  @Column('int') change: number;
  @Column('int') stockAfter: number;
  @Column('text') reason: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('price_tiers')
export class PriceTier {
  @PrimaryColumn('uuid') productId: string;
  @PrimaryColumn('int') minQty: number;
  @Column('numeric') unitPrice: string;
}
@Entity('product_availability')
export class ProductAvailability {
  @PrimaryColumn('uuid') productId: string;
  @Column('text') type: AvailabilityType;
  @Column('int', { nullable: true }) days: number | null;
  @Column('int', { nullable: true }) noticeHours: number | null;
  @Column('int', { array: true, nullable: true }) harvestWeekdays: number[] | null;
  @Column('int', { nullable: true }) seasonFromMonth: number | null;
  @Column('int', { nullable: true }) seasonToMonth: number | null;
}
