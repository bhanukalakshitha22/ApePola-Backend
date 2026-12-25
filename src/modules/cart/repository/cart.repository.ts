import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { CartItem } from '../models/cart-item.model.js';

@Injectable()
export class CartRepository extends BaseRepository<CartItem> {
  constructor(tx: TransactionService) { super(tx, CartItem); }
  of(userId: string) { return this.repo.find({ where: { userId }, order: { addedAt: 'ASC', variantId: 'ASC' } }); }
  set(userId: string, variantId: string, quantity: number) { return this.repo.upsert({ userId, variantId, quantity }, ['userId', 'variantId']); }
  remove(userId: string, variantIds: string[]) { return this.repo.delete({ userId, variantId: In(variantIds) }); }
}
