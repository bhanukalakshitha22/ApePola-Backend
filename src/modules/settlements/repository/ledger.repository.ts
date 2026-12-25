import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { StatementDto } from '../dtos/settlements.dto.js';
import { LedgerEntry, LedgerHold } from '../models/settlements.models.js';

@Injectable()
export class LedgerRepository extends BaseRepository<LedgerEntry> {
  constructor(tx: TransactionService) { super(tx, LedgerEntry); }
  private get holds() { return this.tx.manager.getRepository(LedgerHold); }
  addHold(h: Partial<LedgerHold>) { return this.holds.insert(h); }
  lockedHold(suborderId: string) { return this.holds.findOne({ where: { suborderId }, lock: { mode: 'pessimistic_write' } }); }
  updateHold(suborderId: string, change: Partial<LedgerHold>) { return this.holds.update({ suborderId }, change); }
  async toRelease() { return (await this.query<{ id: string }>('SELECT suborder_id AS id FROM ledger_holds h WHERE ended_at IS NOT NULL AND released_at IS NULL AND NOT EXISTS (SELECT 1 FROM ledger_disputes d WHERE d.suborder_id = h.suborder_id) ORDER BY ended_at LIMIT 500')).map((r) => r.id); }

  async inDispute(suborderId: string) { return (await this.query('SELECT 1 FROM ledger_disputes WHERE suborder_id = $1 LIMIT 1', [suborderId])).length > 0; }
  addDispute(suborderId: string, ticketId: string) { return this.query('INSERT INTO ledger_disputes (ticket_id, suborder_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [ticketId, suborderId]); }
  async endDispute(ticketId: string): Promise<string | null> { const [rows] = await this.tx.manager.query('DELETE FROM ledger_disputes WHERE ticket_id = $1 RETURNING suborder_id AS id', [ticketId]); return rows[0]?.id ?? null; }

  add(e: Partial<LedgerEntry>) { return this.repo.insert(e); }
  hasFee(suborderId: string) { return this.repo.existsBy({ suborderId, type: 'fee' }); }
  /** Lines of a parcel are "pending" until its money is released. Everything else counts at once. */
  async balance(storeId: string) {
    const [r] = await this.query<{ pending: string; available: string }>(`SELECT
      coalesce(sum(e.amount) FILTER (WHERE h.suborder_id IS NOT NULL AND h.released_at IS NULL), 0)::numeric(12,2) AS pending,
      coalesce(sum(e.amount) FILTER (WHERE h.suborder_id IS NULL OR h.released_at IS NOT NULL), 0)::numeric(12,2) AS available
      FROM ledger_entries e LEFT JOIN ledger_holds h ON h.suborder_id = e.suborder_id WHERE e.store_id = $1`, [storeId]);
    return r;
  }
  async statement(storeId: string, f: StatementDto) {
    return this.query<{ total: string }>(`SELECT e.id, e.type, e.amount, e.reference, e.created_at AS "createdAt",
      CASE WHEN h.suborder_id IS NOT NULL AND h.released_at IS NULL THEN 'pending' ELSE 'available' END AS state, h.hold_until AS "availableFrom", count(*) OVER () AS total
      FROM ledger_entries e LEFT JOIN ledger_holds h ON h.suborder_id = e.suborder_id
      WHERE e.store_id = $1 AND ($2::date IS NULL OR e.created_at >= $2::date::timestamp AT TIME ZONE 'Asia/Colombo') AND ($3::date IS NULL OR e.created_at < ($3::date + 1)::timestamp AT TIME ZONE 'Asia/Colombo')
      ORDER BY e.created_at DESC, e.id LIMIT $4 OFFSET $5`, [storeId, f.from ?? null, f.to ?? null, f.size, (f.page - 1) * f.size]);
  }
}
