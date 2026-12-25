import { Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { ProductVariant, StockMovement } from '../models/products.models.js';

@Injectable()
export class StockRepository extends BaseRepository<StockMovement> {
  constructor(tx: TransactionService) { super(tx, StockMovement); }
  /** Everyone who changes this stock waits here, so two people never use the same number (4.3). */
  lockedVariant(id: string, productId: string) { return this.tx.manager.findOne(ProductVariant, { where: { id, productId, removedAt: IsNull() }, lock: { mode: 'pessimistic_write' } }); }
  setStock(variantId: string, stock: number) { return this.tx.manager.update(ProductVariant, { id: variantId }, { stock }); }
  async freeze(variantIds: string[]) { await this.query('SELECT id FROM products WHERE id IN (SELECT product_id FROM product_variants WHERE id = ANY ($1)) ORDER BY id FOR KEY SHARE', [variantIds]); }
  /** False when not enough is free. The database checks and changes it in one step, so two buyers never get the same last item (4.3). */
  async reserve(variantId: string, n: number) {
    const [, changed] = await this.tx.manager.query('UPDATE product_variants SET reserved = reserved + $2 WHERE id = $1 AND removed_at IS NULL AND stock - reserved >= $2', [variantId, n]);
    return changed === 1;
  }
  async release(variantId: string, n: number) { await this.tx.manager.query('UPDATE product_variants SET reserved = reserved - $2 WHERE id = $1', [variantId, n]); }
  async sell(variantId: string, n: number): Promise<{ stock: number; name: string | null; low_stock_level: number }> {
    const [[row]] = await this.tx.manager.query('UPDATE product_variants SET stock = stock - $2, reserved = reserved - $2 WHERE id = $1 RETURNING stock, name, low_stock_level', [variantId, n]);
    return row;
  }
  async giveBack(variantId: string, n: number): Promise<number> { return (await this.tx.manager.query('UPDATE product_variants SET stock = stock + $2 WHERE id = $1 RETURNING stock', [variantId, n]))[0][0].stock; }
  async countSold(productId: string, n: number) { await this.tx.manager.query('UPDATE products SET sold_count = greatest(sold_count + $2, 0) WHERE id = $1', [productId, n]); }
  add(m: Partial<StockMovement>) { return this.repo.insert(m); }
  history(productId: string, take: number, skip: number): Promise<{ total: string }[]> {
    return this.query(`SELECT v.name AS option, m.change, m.stock_after AS "stockAfter", m.reason, CASE WHEN m.suborder_id IS NULL THEN u.name END AS "changedBy", m.created_at AS "createdAt", count(*) OVER () AS total
      FROM stock_movements m JOIN product_variants v ON v.id = m.variant_id LEFT JOIN users u ON u.id = m.user_id
      WHERE v.product_id = $1 ORDER BY m.created_at DESC, m.id LIMIT $2 OFFSET $3`, [productId, take, skip]);
  }
}
