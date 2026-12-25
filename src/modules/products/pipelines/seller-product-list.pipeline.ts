import type { Repository } from 'typeorm';
import type { SellerProductFilterDto } from '../dtos/products.dto.js';
import type { Product } from '../models/products.models.js';

export function sellerProductList(repo: Repository<Product>, storeId: string, f: SellerProductFilterDto) {
  const q = repo.createQueryBuilder('p').select(['p.id', 'p.createdAt']).where('p.storeId = :storeId AND p.removedAt IS NULL', { storeId });
  if (f.status) q.andWhere('p.status = :status', { status: f.status });
  if (f.q) q.andWhere('EXISTS (SELECT 1 FROM product_translations t WHERE t.product_id = p.id AND t.name ILIKE :q)', { q: `%${f.q.replace(/[\\%_]/g, '\\$&')}%` });
  return q.orderBy('p.createdAt', 'DESC').addOrderBy('p.id').skip((f.page - 1) * f.size).take(f.size).getManyAndCount();
}
