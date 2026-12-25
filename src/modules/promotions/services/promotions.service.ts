import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import type { PromoCodeDto } from '../dtos/promotions.dto.js';
import { PromoType } from '../enums/promo-type.enum.js';
import { PromotionsRepository } from '../repository/promotions.repository.js';

export type PromoProblem = 'PROMO_NOT_FOUND' | 'PROMO_ENDED' | 'PROMO_MIN_ORDER' | 'PROMO_USED_UP' | 'PROMO_ALREADY_USED';

@Injectable()
export class PromotionsService {
  constructor(private readonly promos: PromotionsRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  /** Two customers cannot take the last use together. Call this first, inside the transaction of the order. */
  lock(code: string) { return this.tx.lock(`promo:${code}`); }

  /** `userId` is null for a visitor. Then the limit for each customer is checked when the order is placed. */
  async check(code: string, productsTotal: number, userId: string | null, now = new Date()) {
    const p = await this.promos.byCode(code);
    const no = (problem: PromoProblem) => ({ problem, minOrder: p?.minOrder ?? null, promo: null });
    if (!p || !p.isActive || now < p.startsAt) return no('PROMO_NOT_FOUND');
    if (now >= p.endsAt) return no('PROMO_ENDED');
    if (p.minOrder != null && productsTotal < Number(p.minOrder)) return no('PROMO_MIN_ORDER');
    if (p.usageLimit != null && (await this.promos.uses(p.id)) >= p.usageLimit) return no('PROMO_USED_UP');
    if (userId && p.perUserLimit != null && (await this.promos.uses(p.id, userId)) >= p.perUserLimit) return no('PROMO_ALREADY_USED');
    return { problem: null, minOrder: p.minOrder, promo: { id: p.id, code: p.code, type: p.type, value: p.value } };
  }
  async use(promoCodeId: string, orderId: string, userId: string) { await this.promos.addUse({ promoCodeId, orderId, userId }); }
  /** The whole order was cancelled, so the code can be used again. */
  async release(orderId: string) { await this.promos.removeUse(orderId); }

  // ---- administrator ----
  async list() {
    const rows = [];
    for (const p of await this.promos.list()) rows.push({ ...p, used: await this.promos.uses(p.id) });
    return rows;
  }
  async save(by: string, dto: PromoCodeDto, id?: string) {
    if (dto.endsAt <= dto.startsAt) throw new BadRequestException({ code: 'DATES', message: 'The end must be after the start.' });
    if (dto.type === PromoType.Percent && (dto.value < 1 || dto.value > 100)) throw new BadRequestException({ code: 'PERCENT', message: 'Use a percentage from 1 to 100.' });
    if (dto.type === PromoType.Fixed && dto.value <= 0) throw new BadRequestException({ code: 'AMOUNT', message: 'Enter an amount.' });
    if (id && !(await this.promos.byId(id))) throw new NotFoundException({ code: 'PROMO_NOT_FOUND', message: 'This code does not exist.' });
    return this.tx.run(async () => {
      const p = await this.promos.save({ ...(id && { id }), code: dto.code, type: dto.type, value: String(dto.type === PromoType.FreeDelivery ? 0 : dto.value), minOrder: dto.minOrder == null ? null : String(dto.minOrder), usageLimit: dto.usageLimit ?? null, perUserLimit: dto.perUserLimit ?? null, startsAt: dto.startsAt, endsAt: dto.endsAt, isActive: dto.isActive ?? true });
      await this.audit.record(by, `promo_code.${id ? 'change' : 'add'}`, 'promo_code', p.id, dto.code);
      return this.promos.byId(p.id);
    });
  }
}
