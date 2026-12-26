import type { Repository } from 'typeorm';
import type { SellerProductFilterDto } from '../dtos/products.dto.js';
import type { Product } from '../models/products.models.js';
import { LIMITED } from '../services/availability.js';

/** Only for kinds where the stock is a real limit (INV-04). `types` is the parameter with those kinds. */
const low = (types: string) => `EXISTS (SELECT 1 FROM product_variants v JOIN product_availability a ON a.product_id = v.product_id
  WHERE v.product_id = p.id AND v.removed_at IS NULL AND a.type = ANY (${types}) AND (v.stock < v.low_stock_level OR v.stock = 0))`;

export function sellerProductList(repo: Repository<Product>, storeId: string, f: SellerProductFilterDto) {
  const q = repo.createQueryBuilder('p').select(['p.id', 'p.createdAt']).where('p.storeId = :storeId AND p.removedAt IS NULL', { storeId });
  if (f.status) q.andWhere('p.status = :status', { status: f.status });
  if (f.q) q.andWhere('EXISTS (SELECT 1 FROM product_translations t WHERE t.product_id = p.id AND t.name ILIKE :q)', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  if (f.stock) q.andWhere(low(':types'), { types: LIMITED });
  return q.orderBy('p.createdAt', 'DESC').addOrderBy('p.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}

/** How many products are in each status, and how many need new stock. */
export async function sellerProductCounts(repo: Repository<Product>, storeId: string): Promise<Record<string, number>> {
  const rows: { status: string; n: number; low: number }[] = await repo.query(`SELECT p.status, count(*)::int AS n, (count(*) FILTER (WHERE ${low('$2')}))::int AS low FROM products p WHERE p.store_id = $1 AND p.removed_at IS NULL GROUP BY p.status`, [storeId, LIMITED]);
  return { ...Object.fromEntries(rows.map((r) => [r.status, r.n])), all: rows.reduce((n, r) => n + r.n, 0), low: rows.reduce((n, r) => n + r.low, 0) };
}
