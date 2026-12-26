import { BadRequestException, ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { SentFile } from '../../../common/files.js';
import { paged } from '../../../common/dtos/page.dto.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { SuborderStatus } from '../../orders/enums/orders.enums.js';
import { colomboTime, OrderStepsService } from '../../orders/services/order-steps.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { StockService } from '../../products/services/stock.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { AgreeDto, AskReturnDto, ReceivedDto, ReturnFilterDto, SellerAnswerDto } from '../dtos/returns.dto.js';
import { Fault, ReturnAnswer as A, ReturnOutcome as O, ReturnStatus as S } from '../enums/returns.enums.js';
import type { ReturnRequest } from '../models/returns.models.js';
import { ReturnsRepository } from '../repository/returns.repository.js';
import { ANSWER_DAYS, itemUntil, needsPhoto } from '../validators/return-rules.js';
import { type Case, ReturnStepsService, type Who } from './return-steps.service.js';
import { ReturnViewsService } from './return-views.service.js';

/** How many of a product nobody asked back yet. */
const left = (bought: number, earlier: ReturnRequest[]) => bought - earlier.filter((r) => r.outcome !== O.Withdrawn).reduce((n, r) => n + r.quantity, 0);

/** What customers and shops do with a return (RET-01 to RET-06). */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly returns: ReturnsRepository, private readonly steps: ReturnStepsService, private readonly views: ReturnViewsService, private readonly orders: OrdersService, private readonly orderSteps: OrderStepsService,
    private readonly stock: StockService, private readonly stores: StoresService, private readonly sellers: ApplicationsService, private readonly notifications: NotificationsService, private readonly storage: StorageService,
  ) {}

  // ---- the customer ----
  /** What can still be returned. `ask` checks everything again. */
  async options(userId: string, parcelId: string) {
    const { p, side } = await this.orders.parcelOf(userId, parcelId);
    if (side !== 'customer') throw this.steps.missing();
    const all = await this.returns.ofParcel(p.id);
    const shop = (await this.orderSteps.shops([p])).get(p.storeId)!;
    return {
      id: p.id, number: p.number, shop: { name: shop.name, slug: shop.slug },
      items: p.items.map((i) => {
        const earlier = all.filter((r) => r.orderItemId === i.id);
        const until = p.status === SuborderStatus.Delivered ? itemUntil(p.deliveredAt!, i.isFresh) : null;
        return { id: i.id, name: i.productName, optionName: i.optionName, unitPrice: i.unitPrice, isFresh: i.isFresh, left: left(i.quantity, earlier), until, inTime: !!until && new Date() <= until, openReturnId: earlier.find((r) => !r.closedAt)?.id ?? null };
      }),
    };
  }
  async ask(userId: string, d: AskReturnDto, files: SentFile[] = []) {
    const { side } = await this.orders.parcelOf(userId, d.parcelId);
    if (side !== 'customer') throw this.steps.missing();
    const id = await this.steps.withFiles(files, (keys) => this.orderSteps.changeParcel(d.parcelId, async (_o, p) => {
      const item = p.items.find((i) => i.id === d.itemId);
      if (!item) throw new BadRequestException({ code: 'ITEM_NOT_FOUND', message: 'This product is not in the parcel.' });
      const over = p.status !== SuborderStatus.Delivered || new Date() > itemUntil(p.deliveredAt!, item.isFresh);
      if (over) throw new ConflictException({ code: 'RETURN_TIME_OVER', message: p.deliveredAt ? 'The time for a return is over.' : 'You can ask for a return after the delivery.' });
      if (needsPhoto(d.reason, item.isFresh) && !keys.length) throw new UnprocessableEntityException({ code: 'PHOTO_NEEDED', message: 'Please add a photo.' });
      const earlier = (await this.returns.ofParcel(p.id)).filter((r) => r.orderItemId === item.id);
      if (earlier.some((r) => !r.closedAt)) throw new ConflictException({ code: 'ALREADY_ASKED', message: 'There is already an open return for this product.' });
      const most = left(item.quantity, earlier);
      if (d.quantity > most) throw new UnprocessableEntityException({ code: 'QUANTITY', message: `You can ask for a return of ${most} at most.`, left: most });
      const answerBy = new Date(Date.now() + ANSWER_DAYS * 86_400_000);
      const r = await this.returns.add({ suborderId: p.id, orderItemId: item.id, userId, storeId: p.storeId, quantity: d.quantity, reason: d.reason, description: d.description, answerBy });
      if (keys.length) await this.returns.addFiles(r.id, false, keys);
      await this.returns.addEvent({ returnId: r.id, userId, byWhom: 'customer', step: 'asked', text: d.description });
      await this.orderSteps.returnOpened(p);
      const owner = (await this.orderSteps.shops([p])).get(p.storeId)!.ownerId;
      await this.notifications.notify(owner, E.ReturnAsked, { number: r.number, item: `${item.productName.en ?? Object.values(item.productName)[0]} × ${d.quantity}`, before: colomboTime(answerBy) });
      return r.id;
    }));
    return this.one(userId, id);
  }
  async mine(userId: string, f: ReturnFilterDto) { const [rows, total] = await this.returns.list(f, { userId }); return paged(await this.views.many(rows), total, f); }
  /** For the customer and the shop. */
  async one(userId: string, id: string) {
    const r = await this.returns.byId(id);
    if (!r || (r.userId !== userId && (await this.owner(r.storeId)) !== userId)) throw this.steps.missing();
    return (await this.views.many([r]))[0];
  }
  async file(userId: string, id: string, fileId: string) {
    await this.one(userId, id);
    return this.link(id, fileId);
  }
  async link(id: string, fileId: string) {
    const f = await this.returns.file(id, fileId);
    if (!f) throw this.steps.missing();
    return this.storage.privateLink(f.fileKey);
  }
  /** Yes or no to a part of the money. "No" goes to support. */
  agree(userId: string, id: string, d: AgreeDto) {
    return this.asCustomer(userId, id, async (c, who) => {
      if (!c.r.needsAgreement || c.r.supportSince) throw this.steps.wrong(c.r);
      if (!d.agree) return this.steps.toSupport(c, who, 'offer_refused', d.text ?? null, { needsAgreement: false });
      await this.steps.set(c.r, { needsAgreement: false, answeredAt: new Date() }, who, 'agreed', d.text ?? null);
      await this.steps.tell(c.ownerId, c.r, 'agreed');
      await this.steps.afterYes(c, who);
    });
  }
  /** The shop answered, but something is wrong, for example the replacement never came. */
  askSupport(userId: string, id: string, reason: string) {
    return this.asCustomer(userId, id, async (c, who) => {
      if (c.r.status === S.Requested || c.r.supportSince) throw this.steps.wrong(c.r);
      await this.steps.toSupport(c, who, 'support_asked', reason);
    });
  }
  confirmReplacement(userId: string, id: string) {
    return this.asCustomer(userId, id, async (c, who) => {
      if (!c.r.replacementSentAt) throw this.steps.wrong(c.r);
      await this.steps.close(c, S.Closed, O.Replace, who, 'replacement_received');
      await this.steps.tell(c.ownerId, c.r, 'closed');
    });
  }
  withdraw(userId: string, id: string) {
    return this.asCustomer(userId, id, async (c, who) => {
      // After the product came back or a new one was sent, it cannot be undone.
      if (c.r.status === S.ItemReceived || c.r.replacementSentAt) throw this.steps.wrong(c.r);
      await this.steps.close(c, S.Closed, O.Withdrawn, who, 'withdrawn');
      await this.steps.tell(c.ownerId, c.r, 'closed');
    });
  }

  // ---- the shop ----
  async ofShop(userId: string, f: ReturnFilterDto) {
    const storeId = await this.stores.idOf(await this.sellers.approvedBusinessId(userId));
    const [rows, total] = await this.returns.list(f, { storeId });
    return { ...paged(await this.views.many(rows), total, f), counts: await this.returns.counts({ storeId }) };
  }
  /** Within 2 days (RET-02). */
  async answer(userId: string, id: string, d: SellerAnswerDto, files: SentFile[] = []) {
    // Check first, so a stranger cannot fill the storage.
    await this.one(userId, id);
    return this.steps.withFiles(files, async (keys) => this.asSeller(userId, id, async (c, who) => {
      if (c.r.status !== S.Requested || c.r.supportSince) throw this.steps.wrong(c.r);
      if (keys.length) await this.returns.addFiles(id, true, keys);
      if (d.decision === A.Refund) return this.steps.refund(c, d, who, Fault.Seller, true);
      if (d.decision === A.Replace) return this.steps.replace(c, d, who);
      if (!d.text) throw new UnprocessableEntityException({ code: 'REASON_NEEDED', message: 'Write why you refuse.' });
      const other = d.fault && d.fault !== Fault.Seller ? d.fault : null;
      if (other && !keys.length) throw new UnprocessableEntityException({ code: 'PROOF_NEEDED', message: 'Add a photo or a document as proof.' });
      await this.steps.toSupport(c, who, other ? `refused_${other}` : 'refused', d.text, { status: S.Refused, answeredAt: new Date() });
    }));
  }
  /** Only the shop knows if it can be sold again (RET-06). */
  received(userId: string, id: string, d: ReceivedDto) {
    return this.asSeller(userId, id, async (c, who) => {
      const { r, p } = c;
      if (r.status !== S.Approved || !r.sendBack || r.needsAgreement || r.supportSince) throw this.steps.wrong(r);
      await this.steps.set(r, { status: S.ItemReceived, answeredAt: new Date() }, who, d.canBeSold ? 'received_sellable' : 'received');
      if (d.canBeSold) await this.stock.giveBack([{ ...p.items.find((i) => i.id === r.orderItemId)!, quantity: r.quantity }], p, `Returned ${r.number}`);
      if (r.outcome === O.Refund) await this.steps.payBack(c, who);
    });
  }
  replacementSent(userId: string, id: string, trackingNumber?: string) {
    return this.asSeller(userId, id, async (c, who) => {
      const { r } = c;
      if (r.outcome !== O.Replace || r.replacementSentAt || r.supportSince || r.status !== (r.sendBack ? S.ItemReceived : S.Approved)) throw this.steps.wrong(r);
      await this.steps.set(r, { replacementSentAt: new Date() }, who, 'replacement_sent', trackingNumber ?? null);
      await this.steps.tell(c.o.userId, r, 'replacement_sent', trackingNumber);
    });
  }

  private async asCustomer(userId: string, id: string, work: (c: Case, who: Who) => Promise<void>) {
    await this.steps.change(id, (c) => c.o.userId === userId, (c) => work(c, { id: userId, as: 'customer' }));
    return this.one(userId, id);
  }
  private async asSeller(userId: string, id: string, work: (c: Case, who: Who) => Promise<void>) {
    await this.steps.change(id, (c) => c.ownerId === userId, (c) => work(c, { id: userId, as: 'seller' }));
    return this.one(userId, id);
  }
  private async owner(storeId: string) { return this.sellers.ownerOf(await this.stores.businessOf(storeId)); }
}
