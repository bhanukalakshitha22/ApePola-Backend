import { Injectable } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import * as sql from '../pipelines/reports.pipeline.js';

type Period = { from: string; to: string };
type Totals = { orders: number; cancelled: number; sales: string; commission: string; [x: string]: unknown };

@Injectable()
export class ReportsRepository {
  constructor(private readonly tx: TransactionService) {}
  private rows<T>(text: string, params: unknown[]): Promise<T[]> { return this.tx.manager.query(text, params); }
  async sellerTotals(p: Period, storeId: string) { return (await this.rows<Totals>(sql.SELLER_TOTALS, [p.from, p.to, storeId]))[0]; }
  sellerDays(p: Period, storeId: string) { return this.rows(sql.SELLER_DAYS, [p.from, p.to, storeId]); }
  bestSellers(p: Period, storeId: string) { return this.rows<{ productId: string; quantity: number; sales: string }>(sql.BEST_SELLERS, [p.from, p.to, storeId]); }
  pending(storeId: string) { return this.rows<{ status: string; n: number }>(sql.PENDING, [storeId]); }
  lowStock(storeId: string) { return this.rows<{ productId: string; option: string | null; free: number; level: number }>(sql.LOW_STOCK, [storeId]); }
  statement(p: Period, storeId: string) { return this.rows<Record<string, unknown>>(sql.STATEMENT, [p.from, p.to, storeId]); }
  async adminTotals(p: Period) { return (await this.rows<Totals & { parcels: number; refunded: number }>(sql.ADMIN_TOTALS, [p.from, p.to]))[0]; }
  adminDays(p: Period) { return this.rows(sql.ADMIN_DAYS, [p.from, p.to]); }
  byDistrict(p: Period) { return this.rows(sql.BY_DISTRICT, [p.from, p.to]); }
  byCategory(p: Period) { return this.rows(sql.BY_CATEGORY, [p.from, p.to]); }
  commissions(p: Period) { return this.rows<Record<string, unknown>>(sql.COMMISSIONS, [p.from, p.to]); }
}
