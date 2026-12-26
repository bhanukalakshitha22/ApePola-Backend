import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { fileName, type SentFile } from '../../../common/files.js';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { CommissionsService } from '../../commissions/services/commissions.service.js';
import { DeliveryMethod as M } from '../../delivery/enums/delivery-method.enum.js';
import { DeliveryService } from '../../delivery/services/delivery.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { cents, money } from '../../products/services/prices.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { TaxonomyService } from '../../taxonomy/services/taxonomy.service.js';
import { AddressesService } from '../../users/services/addresses.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { ChangeRequestDto, CustomCheckoutDto, CustomFilterDto, CustomSettingsDto, NewRequestDto, OfferDto } from '../dtos/custom-orders.dto.js';
import { OfferStatus, RequestStatus as S, ShownStatus } from '../enums/custom-orders.enums.js';
import type { CustomOffer, CustomRequest } from '../models/custom-orders.models.js';
import { CustomOrdersRepository } from '../repository/custom-orders.repository.js';
import { canChange, canOffer, inDays, isOpen, isOver, isTooSoon, MAX_OPEN, offerTotals, type OrderState, shownStatus } from '../validators/custom-rules.js';

type Now = { r: CustomRequest; offer: CustomOffer | null; shown: S | ShownStatus; order: OrderState };

/** A customer asks for a special product or quantity, and the shop answers with an offer (CUS). */
@Injectable()
export class CustomOrdersService {
  constructor(
    private readonly custom: CustomOrdersRepository, private readonly orders: OrdersService, private readonly catalog: CatalogService, private readonly stores: StoresService, private readonly sellers: ApplicationsService,
    private readonly commissions: CommissionsService, private readonly delivery: DeliveryService, private readonly taxonomy: TaxonomyService, private readonly geo: GeoService, private readonly addresses: AddressesService,
    private readonly users: UsersService, private readonly notifications: NotificationsService, private readonly storage: StorageService, private readonly tx: TransactionService,
  ) {}

  // ---- settings of a product (CUS-01) ----
  async settings(userId: string, productId: string) { await this.myProduct(userId, productId); return this.view(await this.custom.settings(productId)); }
  async saveSettings(userId: string, productId: string, d: CustomSettingsDto) {
    await this.myProduct(userId, productId);
    if (d.options.some((o) => typeof o !== 'string' || o.length > 60)) throw new BadRequestException({ code: 'OPTIONS', message: 'Each option can have up to 60 letters.' });
    await this.custom.saveSettings({ productId, isEnabled: d.isEnabled, minQty: d.minQty, options: d.options, usualDays: d.usualDays });
    return this.view(await this.custom.settings(productId));
  }
  async publicSettings(slug: string) {
    const s = await this.custom.settings(await this.catalog.idOf(slug));
    return s?.isEnabled ? this.view(s) : { isEnabled: false };
  }

  // ---- the customer ----
  async create(userId: string, d: NewRequestDto, files: SentFile[] = []) {
    const [product] = await this.catalog.some([d.productId]);
    const s = product && (await this.custom.settings(d.productId));
    if (!s?.isEnabled) throw new NotFoundException({ code: 'NOT_POSSIBLE', message: 'This product has no custom orders.' });
    if (product.store.isClosed) throw new ConflictException({ code: 'STORE_CLOSED', message: 'This shop is closed for a while.' });
    if ((await this.ownerOf(product.store.id)) === userId) throw new ForbiddenException({ code: 'OWN_SHOP', message: 'You cannot order from your own shop.' });
    const details = await this.details(userId, d, s.minQty, s.options);
    const saved: { fileKey: string; name: string }[] = [];
    try {
      for (const f of files) saved.push({ fileKey: await this.storage.save('private', 'custom-requests', f, 'document'), name: fileName(f.name) });
      const id = await this.tx.run(async () => {
        await this.tx.lock(`custom:${userId}`);
        if ((await this.custom.open(userId)) >= MAX_OPEN) throw new ConflictException({ code: 'TOO_MANY_REQUESTS', message: `You can have up to ${MAX_OPEN} open requests.` });
        const r = await this.custom.add({ ...details, productId: d.productId, storeId: product.store.id, userId, status: S.WaitingSeller });
        if (saved.length) await this.custom.addFiles(r.id, saved);
        await this.step(r, userId, 'sent', d.requirements);
        return r.id;
      });
      return { ...(await this.one(userId, id)), tooSoon: isTooSoon(d.neededBy, s.usualDays) };
    } catch (e) {
      for (const f of saved) await this.storage.remove('private', f.fileKey);
      throw e;
    }
  }
  async mine(userId: string, f: CustomFilterDto) { const [rows, total] = await this.custom.list({ userId }, f); return { ...paged(await this.views(rows, 'customer'), total, f), counts: await this.custom.counts({ userId }) }; }
  async one(userId: string, id: string) {
    const r = await this.custom.byId(id);
    const side = r?.userId === userId ? 'customer' : r && (await this.ownerOf(r.storeId)) === userId ? 'seller' : null;
    if (!r || !side) throw this.missing();
    return (await this.views([r], side))[0];
  }
  async file(userId: string, id: string, fileId: string) {
    await this.one(userId, id);
    const f = (await this.custom.files([id])).find((x) => x.id === fileId);
    if (!f) throw this.missing();
    return { ...(await this.storage.privateLink(f.fileKey)), name: f.name };
  }
  answer(userId: string, id: string, text: string) {
    return this.asCustomer(userId, id, async ({ r, shown }) => {
      if (shown !== S.Question) throw this.wrong(shown);
      await this.custom.update(id, { status: S.WaitingSeller });
      await this.step(r, userId, 'answer', text);
    });
  }
  /** The old offer ends, and the shop must send a new one (CUS-05). */
  async change(userId: string, id: string, d: ChangeRequestDto) {
    const found = await this.custom.byId(id);
    if (found?.userId !== userId) throw this.missing();
    const s = (await this.custom.settings(found.productId))!;
    if (!s.isEnabled) throw new ConflictException({ code: 'NOT_POSSIBLE', message: 'This product has no custom orders any more.' });
    const details = await this.details(userId, d, s.minQty, [...s.options, ...found.options]);
    const view = await this.asCustomer(userId, id, async ({ r, shown }) => {
      if (!canChange(shown)) throw this.wrong(shown);
      await this.custom.setOffer(id, OfferStatus.Replaced);
      await this.custom.update(id, { ...details, status: S.WaitingSeller, orderId: null });
      await this.step(r, userId, 'changed', d.requirements);
    });
    return { ...view, tooSoon: isTooSoon(d.neededBy, s.usualDays) };
  }
  accept(userId: string, id: string) {
    return this.asCustomer(userId, id, async ({ r, shown }) => {
      if (shown === ShownStatus.OfferExpired) throw this.expired();
      if (shown !== S.AwaitingCustomer) throw this.wrong(shown);
      await this.custom.setOffer(id, OfferStatus.Accepted);
      await this.custom.update(id, { status: S.WaitingPayment });
      await this.step(r, userId, 'accepted');
    });
  }
  rejectOffer(userId: string, id: string, reason: string) {
    return this.asCustomer(userId, id, async ({ r, shown }) => {
      if (shown !== S.AwaitingCustomer) throw this.wrong(shown);
      await this.custom.setOffer(id, OfferStatus.Rejected);
      await this.custom.update(id, { status: S.OfferRejected });
      await this.step(r, userId, 'offer_rejected', reason);
    });
  }
  cancel(userId: string, id: string) {
    return this.asCustomer(userId, id, async ({ r, shown, order }) => {
      if (order === 'open') throw new ConflictException({ code: 'ORDER_OPEN', message: 'You placed the order already. Cancel the order first.' });
      if (!isOpen(shown) && shown !== ShownStatus.OfferExpired) throw this.wrong(shown);
      await this.custom.setOffer(id, OfferStatus.Replaced);
      await this.custom.update(id, { status: S.Cancelled });
      await this.step(r, userId, 'cancelled');
    });
  }
  /** Makes the order with the agreed prices. After that it is paid like every other order (CUS-06, CUS-07). Trying again never makes a second one. */
  async checkout(userId: string, id: string, d: CustomCheckoutDto) {
    return this.tx.run(async () => {
      await this.tx.lock(`orders:${userId}`);
      const { r, offer, shown, order } = await this.now(await this.lockMine(userId, id));
      if (order === 'open' || order === 'paid') return { orderNumber: (await this.orders.state(r.orderId!)).number };
      if (shown === ShownStatus.OfferExpired) throw this.expired();
      if (shown !== S.WaitingPayment || !offer) throw this.wrong(shown);
      const [p] = await this.catalog.facts([r.productId]);
      const [shop] = await this.stores.names([r.storeId]);
      if (p.removed || !p.variantId || !shop.isActive) throw new ConflictException({ code: 'NOT_FOR_SALE', message: 'This shop does not sell this product any more.' });
      const made = await this.orders.placeCustom(userId, {
        productId: p.id, variantId: p.variantId, storeId: r.storeId, name: { en: offer.name }, unit: p.unit, quantity: offer.quantity, unitPrice: offer.unitPrice, prepareDays: offer.preparationDays, isFresh: await this.taxonomy.isFresh(p.categoryId), paymentMethod: d.paymentMethod,
        note: `${r.number}: ${offer.customization}`, to: { receiverName: r.receiverName, receiverPhone: r.receiverPhone, addressLine: r.addressLine, town: r.town, districtId: r.districtId },
        delivery: { method: offer.deliveryMethod, courierId: offer.courierId, pickupLocationId: offer.pickupLocationId, charge: offer.deliveryCharge, time: offer.deliveryTime },
      });
      await this.custom.update(id, { orderId: made.id });
      await this.step(r, userId, 'ordered', made.number, false);
      return { orderNumber: made.number };
    });
  }

  // ---- the shop ----
  async ofShop(userId: string, f: CustomFilterDto) { const who = { storeId: await this.storeOf(userId) }; const [rows, total] = await this.custom.list(who, f); return { ...paged(await this.views(rows, 'seller'), total, f), counts: await this.custom.counts(who) }; }
  /** One at a time (CUS-03). */
  ask(userId: string, id: string, text: string) {
    return this.asSeller(userId, id, async ({ r, shown }) => {
      if (shown !== S.WaitingSeller) throw this.wrong(shown);
      await this.custom.update(id, { status: S.Question });
      await this.step(r, userId, 'question', text);
    });
  }
  reject(userId: string, id: string, reason: string) {
    return this.asSeller(userId, id, async ({ r, shown }) => {
      if (![S.WaitingSeller, S.Question].includes(shown as S)) throw this.wrong(shown);
      await this.custom.update(id, { status: S.Rejected });
      await this.step(r, userId, 'rejected', reason);
    });
  }
  /** What the seller will earn, before sending it (CUS-04). */
  async preview(userId: string, id: string, d: OfferDto) {
    const r = await this.custom.byId(id);
    if (!r || r.storeId !== (await this.storeOf(userId))) throw this.missing();
    await this.checkOffer(r, d);
    return this.earnings(r.storeId, d);
  }
  offer(userId: string, id: string, d: OfferDto) {
    return this.asSeller(userId, id, async ({ r, shown }) => {
      if (!canOffer(shown)) throw this.wrong(shown);
      await this.checkOffer(r, d);
      await this.custom.setOffer(id, OfferStatus.Replaced);
      await this.custom.addOffer({
        requestId: id, name: d.name, quantity: d.quantity, unitPrice: d.unitPrice.toFixed(2), customization: d.customization, preparationDays: d.preparationDays, deliveryMethod: d.deliveryMethod, courierId: d.courierId ?? null,
        pickupLocationId: d.pickupLocationId ?? null, deliveryCharge: d.deliveryCharge.toFixed(2), deliveryTime: d.deliveryTime ?? null, note: d.note ?? null, validUntil: d.validUntil, status: OfferStatus.Open,
      });
      await this.custom.update(id, { status: S.AwaitingCustomer, orderId: null });
      await this.step(r, userId, 'offer', `${d.name}: ${d.quantity} × Rs. ${d.unitPrice.toFixed(2)}`);
    });
  }

  // ---- helpers ----
  private async details(userId: string, d: ChangeRequestDto, minQty: number, options: string[]) {
    if (d.quantity < minQty) throw new UnprocessableEntityException({ code: 'QUANTITY', message: `The smallest quantity is ${minQty}.`, minQty });
    if (d.options.some((o) => !options.includes(o))) throw new BadRequestException({ code: 'OPTIONS', message: 'Choose the changes from the list.' });
    if (d.neededBy < inDays(0) || d.neededBy > inDays(365)) throw new UnprocessableEntityException({ code: 'DATE', message: 'Choose a day in the next 12 months.' });
    const a = await this.addresses.one(userId, d.addressId);
    return { quantity: d.quantity, options: d.options, requirements: d.requirements, neededBy: d.neededBy, districtId: a.districtId, receiverName: a.receiverName, receiverPhone: a.phone, addressLine: a.line, town: a.town };
  }
  private async checkOffer(r: CustomRequest, d: OfferDto) {
    const no = (code: string, message: string) => new UnprocessableEntityException({ code, message });
    if (isOver(d.validUntil) || d.validUntil > inDays(90)) throw no('DATE', 'The offer can end today or in the next 90 days.');
    if (cents(offerTotals(d).total) > 1_000_000_000) throw no('ORDER_TOO_LARGE', 'One order can be up to Rs. 10,000,000.');
    if ((d.deliveryMethod === M.Courier) !== !!d.courierId || (d.deliveryMethod === M.Pickup) !== !!d.pickupLocationId) throw no('DELIVERY', 'Choose the courier or the pickup place.');
    if (d.courierId && !(await this.delivery.couriers()).some((c) => c.id === d.courierId)) throw no('DELIVERY', 'Choose a courier from the list.');
    if (d.pickupLocationId && !(await this.stores.pickupLocations([r.storeId])).some((p) => p.id === d.pickupLocationId)) throw no('DELIVERY', 'Choose one of your pickup places.');
    if (d.deliveryMethod === M.Pickup && d.deliveryCharge) throw no('DELIVERY', 'Pickup is free.');
  }
  private async earnings(storeId: string, o: { quantity: number; unitPrice: string | number; deliveryCharge: string | number }) {
    const t = offerTotals(o);
    const { rate, amount } = await this.commissions.of(storeId, cents(t.productsTotal));
    return { ...t, commissionRate: rate, commission: money(amount), earnings: money(cents(t.total) - amount) };
  }
  /** Saved in the history of both sides. The other side gets a message. */
  private async step(r: CustomRequest, userId: string, step: string, text: string | null = null, tell = true) {
    await this.custom.addEvent({ requestId: r.id, userId, step, text });
    if (tell) await this.notifications.notify(userId === r.userId ? await this.ownerOf(r.storeId) : r.userId, E.CustomUpdate, { number: r.number, step, ...(text && ['question', 'answer', 'rejected', 'offer', 'offer_rejected'].includes(step) && { text }) });
  }
  private async now(r: CustomRequest): Promise<Now> {
    const offer = (await this.custom.offers([r.id])).find((o) => o.status === OfferStatus.Open || o.status === OfferStatus.Accepted) ?? null;
    const order = r.orderId ? (await this.orders.state(r.orderId)).state : null;
    return { r, offer, order, shown: shownStatus(r.status, offer?.validUntil ?? null, order) };
  }
  private async lockMine(userId: string, id: string) {
    const r = await this.custom.locked(id);
    if (r?.userId !== userId) throw this.missing();
    return r;
  }
  private async asCustomer(userId: string, id: string, work: (n: Now) => Promise<void>) {
    await this.tx.run(async () => work(await this.now(await this.lockMine(userId, id))));
    return this.one(userId, id);
  }
  private async asSeller(userId: string, id: string, work: (n: Now) => Promise<void>) {
    const storeId = await this.storeOf(userId);
    await this.tx.run(async () => {
      const r = await this.custom.locked(id);
      if (r?.storeId !== storeId) throw this.missing();
      await work(await this.now(r));
    });
    return this.one(userId, id);
  }
  private async views(rows: CustomRequest[], side: 'customer' | 'seller') {
    const ids = rows.map((r) => r.id);
    const [files, events, offers, products] = [await this.custom.files(ids), await this.custom.events(ids), await this.custom.offers(ids), await this.catalog.facts(rows.map((r) => r.productId))];
    const shops = await this.stores.names([...new Set(rows.map((r) => r.storeId))]);
    const places = await this.stores.pickupPlaces(offers.flatMap((o) => o.pickupLocationId ?? []));
    const couriers = await this.delivery.couriers(true);
    const out = [];
    for (const r of rows) {
      const live = offers.find((o) => o.requestId === r.id && [OfferStatus.Open, OfferStatus.Accepted].includes(o.status)) ?? null;
      const order = r.orderId ? await this.orders.state(r.orderId) : null;
      const p = products.find((x) => x.id === r.productId)!;
      const shop = shops.find((s) => s.id === r.storeId)!;
      const customer = (await this.users.find(r.userId))!;
      out.push({
        id: r.id, number: r.number, status: shownStatus(r.status, live?.validUntil ?? null, order?.state ?? null), createdAt: r.createdAt, product: { id: p.id, slug: p.slug, name: p.name, unit: p.unit, imageUrl: p.imageUrl }, shop: { name: shop.name, slug: shop.slug },
        quantity: r.quantity, options: r.options, requirements: r.requirements, neededBy: r.neededBy,
        // The shop needs the place for the delivery charge. The full address comes with the paid order.
        to: { town: r.town, districtId: r.districtId, district: await this.geo.nameOf(r.districtId), ...(side === 'customer' && { name: r.receiverName, phone: r.receiverPhone, line: r.addressLine }) },
        ...(side === 'seller' && { customer: { name: customer.name } }), files: files.filter((f) => f.requestId === r.id).map((f) => ({ id: f.id, name: f.name })),
        offer: live && {
          name: live.name, quantity: live.quantity, unitPrice: live.unitPrice, customization: live.customization, preparationDays: live.preparationDays, note: live.note, validUntil: live.validUntil,
          delivery: { method: live.deliveryMethod, charge: live.deliveryCharge, time: live.deliveryTime, courier: couriers.find((c) => c.id === live.courierId)?.name ?? null, pickup: places.find((x) => x.id === live.pickupLocationId) ?? null },
          ...(side === 'seller' ? await this.earnings(r.storeId, live) : offerTotals(live)),
        },
        // An order that was not paid in time is gone, and a new one can be placed.
        orderNumber: order && order.state !== 'cancelled' ? order.number : null, history: events.filter((e) => e.requestId === r.id).map((e) => ({ by: e.userId === r.userId ? 'customer' : 'seller', step: e.step, text: e.text, at: e.createdAt })),
      });
    }
    return out;
  }
  private view(s: { isEnabled: boolean; minQty: number; options: string[]; usualDays: number } | null) { return s ? { isEnabled: s.isEnabled, minQty: s.minQty, options: s.options, usualDays: s.usualDays } : { isEnabled: false, minQty: 10, options: [], usualDays: 7 }; }
  private async myProduct(userId: string, productId: string) {
    const [p] = await this.catalog.facts([productId]);
    if (!p || p.removed || p.storeId !== (await this.storeOf(userId))) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This product does not exist.' });
  }
  private async storeOf(userId: string) { return this.stores.idOf(await this.sellers.approvedBusinessId(userId)); }
  private async ownerOf(storeId: string) { return this.sellers.ownerOf(await this.stores.businessOf(storeId)); }
  private missing() { return new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'This request does not exist.' }); }
  private expired() { return new ConflictException({ code: 'OFFER_EXPIRED', message: 'This offer has ended. Ask the shop for a new one.' }); }
  private wrong(status: string) { return new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status }); }
}
