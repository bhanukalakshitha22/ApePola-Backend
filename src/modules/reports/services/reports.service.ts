import { Injectable } from '@nestjs/common';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { LedgerService } from '../../settlements/services/ledger.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { PeriodDto } from '../dtos/reports.dto.js';
import { ReportsRepository } from '../repository/reports.repository.js';
import { percent, period, toCsv } from '../validators/report-rules.js';

@Injectable()
export class ReportsService {
  constructor(private readonly reports: ReportsRepository, private readonly stores: StoresService, private readonly sellers: ApplicationsService, private readonly catalog: CatalogService, private readonly ledger: LedgerService, private readonly audit: AuditLogsService) {}

  /** REP-01 */
  async seller(userId: string, d: PeriodDto) {
    const businessId = await this.sellers.approvedBusinessId(userId);
    const shop = await this.stores.mine(businessId);
    const p = period(d.from, d.to);
    const [totals, days, best, pending, low, balance] = await Promise.all([this.reports.sellerTotals(p, shop.id), this.reports.sellerDays(p, shop.id), this.reports.bestSellers(p, shop.id), this.reports.pending(shop.id), this.reports.lowStock(shop.id), this.ledger.balance(shop.id)]);
    const facts = await this.catalog.facts([...best, ...low].map((x) => x.productId));
    const named = <T extends { productId: string }>(rows: T[]) => rows.map((x) => { const f = facts.find((y) => y.id === x.productId)!; return { ...x, name: f.name, imageUrl: f.imageUrl }; });
    return { ...p, totals, days, bestSellers: named(best), now: { pendingOrders: pending.reduce((n, x) => n + x.n, 0), byStatus: Object.fromEntries(pending.map((x) => [x.status, x.n])), lowStock: named(low), balance, rating: shop.rating } };
  }
  async statementCsv(userId: string, d: PeriodDto) {
    const p = period(d.from, d.to);
    const rows = await this.reports.statement(p, await this.stores.idOf(await this.sellers.approvedBusinessId(userId)));
    return { name: `apepola-statement-${p.from}-${p.to}.csv`, text: toCsv(['Date', 'Reference', 'Type', 'Amount (Rs)', 'State'], rows.map((r) => [r.at, r.reference, r.type, r.amount, r.state])) };
  }

  /** REP-02 */
  async admin(d: PeriodDto) {
    const p = period(d.from, d.to);
    const [totals, days, byDistrict, byCategory] = await Promise.all([this.reports.adminTotals(p), this.reports.adminDays(p), this.reports.byDistrict(p), this.reports.byCategory(p)]);
    return { ...p, totals, days, cancellationRate: percent(totals.cancelled, totals.parcels), refundRate: percent(totals.refunded, totals.parcels), byDistrict, byCategory };
  }
  async commissionsCsv(by: string, d: PeriodDto) {
    const p = period(d.from, d.to);
    const rows = await this.reports.commissions(p);
    await this.audit.record(by, 'report.commissions', 'report', `${p.from} ${p.to}`);
    return { name: `apepola-commission-${p.from}-${p.to}.csv`, text: toCsv(['Paid on', 'Parcel', 'Shop', 'Status', 'Products (Rs)', 'Rate (%)', 'Commission (Rs)', 'Given back (Rs)', 'Net commission (Rs)'], rows.map((r) => [r.at, r.number, r.shop, r.status, r.products, r.rate, r.commission, r.back, r.net])) };
  }
}
