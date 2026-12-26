import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type PageDto, paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { NotificationEvent } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { StockRepository } from '../repository/stock.repository.js';

export type StockItem = { variantId: string; productId: string; quantity: number; holdsStock: boolean };
export type SoldItem = StockItem & { name: string; suborder: { id: string; number: string }; ownerId: string };
/** Always in the same order, so two orders never wait for each other forever. */
const sorted = <T extends StockItem>(items: T[]) => [...items].sort((a, b) => (a.variantId < b.variantId ? -1 : 1));
const productIds = (items: StockItem[]) => [...new Set(items.map((i) => i.productId))].sort();

/** The only place that changes stock. Every change is saved with a reason (INV-03). */
@Injectable()
export class StockService {
  constructor(private readonly stock: StockRepository, private readonly notifications: NotificationsService, private readonly tx: TransactionService) {}

  async first(variantId: string, stock: number, userId: string) {
    if (stock > 0) await this.stock.add({ variantId, userId, change: stock, stockAfter: stock, reason: 'First stock' });
  }
  /** `next` gets the stock of this moment, so an order that comes at the same time is not lost. `alert` tells whom to warn when the stock falls below the level they chose (INV-04). */
  async set(variantId: string, productId: string, next: (now: number) => number, reason: string, userId: string, alert: { ownerId: string; name: string } | null) {
    await this.tx.run(async () => {
      const v = await this.stock.lockedVariant(variantId, productId);
      if (!v) throw new NotFoundException({ code: 'OPTION_NOT_FOUND', message: 'This option does not exist.' });
      const stock = next(v.stock);
      if (v.stock === stock) return;
      if (stock < 0 || stock > 1_000_000) throw new ConflictException({ code: 'STOCK_IMPOSSIBLE', message: stock < 0 ? `You have only ${v.stock}, so you cannot take away more.` : 'This is too much stock.', stock: v.stock });
      if (stock < v.reserved) throw new ConflictException({ code: 'STOCK_RESERVED', message: `Customers are paying for ${v.reserved} now, so the stock cannot be lower than that.`, reserved: v.reserved });
      await this.stock.setStock(v.id, stock);
      await this.stock.add({ variantId: v.id, userId, change: stock - v.stock, stockAfter: stock, reason });
      if (alert && v.stock >= v.lowStockLevel && stock < v.lowStockLevel)
        await this.notifications.notify(alert.ownerId, NotificationEvent.LowStock, { name: [alert.name, v.name].filter(Boolean).join(' - '), left: String(stock) });
    });
  }
  // ---- orders (INV-01). Call these inside the transaction of the order. Products always come before options, as in an edit by the seller ----
  /** Sellers cannot change these products until the transaction ends, so the price that was checked is the price that is saved. */
  async freeze(variantIds: string[]) { await this.stock.freeze(variantIds); }
  /** False when something is sold out. Then stop the whole order. Call `freeze` first. */
  async reserve(items: StockItem[]) {
    for (const i of sorted(items)) if (i.holdsStock && !(await this.stock.reserve(i.variantId, i.quantity))) return false;
    return true;
  }
  async release(items: StockItem[]) {
    await this.stock.freeze(items.map((i) => i.variantId));
    for (const i of sorted(items)) if (i.holdsStock) await this.stock.release(i.variantId, i.quantity);
  }
  /** The customer paid, so the reservation becomes a sale. */
  async sell(items: SoldItem[]) {
    await this.count(items, 1);
    for (const i of sorted(items)) {
      if (!i.holdsStock) continue;
      const v = await this.stock.sell(i.variantId, i.quantity);
      await this.stock.add({ variantId: i.variantId, suborderId: i.suborder.id, change: -i.quantity, stockAfter: v.stock, reason: `Order ${i.suborder.number}` });
      if (v.stock < v.low_stock_level && v.stock + i.quantity >= v.low_stock_level) await this.notifications.notify(i.ownerId, NotificationEvent.LowStock, { name: [i.name, v.name].filter(Boolean).join(' - '), left: String(v.stock) });
    }
  }
  async giveBack(items: StockItem[], suborder: { id: string; number: string }, reason = `Cancelled ${suborder.number}`) {
    await this.count(items, -1);
    for (const i of sorted(items)) if (i.holdsStock) await this.stock.add({ variantId: i.variantId, suborderId: suborder.id, change: i.quantity, stockAfter: await this.stock.giveBack(i.variantId, i.quantity), reason });
  }
  private async count(items: StockItem[], sign: 1 | -1) {
    for (const id of productIds(items)) await this.stock.countSold(id, sign * items.reduce((n, i) => n + (i.productId === id ? i.quantity : 0), 0));
  }

  async history(productId: string, p: PageDto) {
    const rows = await this.stock.history(productId, p.size, (p.page - 1) * p.size);
    return paged(rows.map(({ total: _t, ...r }) => r), Number(rows[0]?.total ?? 0), p);
  }
}
