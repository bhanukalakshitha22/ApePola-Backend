import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { PromoCode, PromoUse } from '../models/promotions.models.js';

@Injectable()
export class PromotionsRepository extends BaseRepository<PromoCode> {
  constructor(tx: TransactionService) { super(tx, PromoCode); }
  list() { return this.repo.find({ order: { createdAt: 'DESC' } }); }
  byId(id: string) { return this.repo.findOneBy({ id }); }
  byCode(code: string) { return this.repo.findOneBy({ code }); }
  save(p: Partial<PromoCode>) { return this.repo.save(p); }
  uses(promoCodeId: string, userId?: string) { return this.tx.manager.countBy(PromoUse, { promoCodeId, ...(userId && { userId }) }); }
  addUse(u: PromoUse) { return this.tx.manager.insert(PromoUse, u); }
  removeUse(orderId: string) { return this.tx.manager.delete(PromoUse, { orderId }); }
}
