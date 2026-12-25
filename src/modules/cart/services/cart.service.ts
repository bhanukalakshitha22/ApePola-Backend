import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { type CartLineDto, MAX_LINES, type QuoteDto } from '../dtos/cart.dto.js';
import { CartRepository } from '../repository/cart.repository.js';
import { QuoteService } from './quote.service.js';

/** The saved cart of a customer (CHK-01). A cart does not hold stock. Only an order does. */
@Injectable()
export class CartService {
  constructor(private readonly cart: CartRepository, private readonly quotes: QuoteService, private readonly catalog: CatalogService, private readonly tx: TransactionService) {}

  async quote(userId: string, dto: QuoteDto) { return this.quotes.quote(userId, await this.cart.of(userId), dto); }
  async lines(userId: string) { return (await this.cart.of(userId)).map(({ variantId, quantity }) => ({ variantId, quantity })); }

  async set(userId: string, variantId: string, quantity: number) {
    if (!(await this.catalog.buyable([variantId])).length) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This product is not on ApePola.' });
    await this.tx.run(async () => {
      await this.tx.lock(`cart:${userId}`);
      const mine = await this.cart.of(userId);
      if (mine.length >= MAX_LINES && !mine.some((l) => l.variantId === variantId)) throw new ConflictException({ code: 'CART_FULL', message: `A cart can hold ${MAX_LINES} different products.` });
      await this.cart.set(userId, variantId, quantity);
    });
  }
  async remove(userId: string, variantIds: string[]) { await this.cart.remove(userId, variantIds); }

  /** After login: adds what the visitor chose. Sending it twice changes nothing, because the larger quantity stays. */
  async merge(userId: string, items: CartLineDto[]) {
    const ok = new Set((await this.catalog.buyable(items.map((i) => i.variantId))).map((b) => b.variantId));
    await this.tx.run(async () => {
      await this.tx.lock(`cart:${userId}`);
      const mine = new Map((await this.lines(userId)).map((l) => [l.variantId, l.quantity]));
      for (const { variantId, quantity } of items) {
        const old = mine.get(variantId);
        if (!ok.has(variantId) || (old ?? 0) >= quantity || (!old && mine.size >= MAX_LINES)) continue;
        mine.set(variantId, quantity);
        await this.cart.set(userId, variantId, quantity);
      }
    });
  }
}
