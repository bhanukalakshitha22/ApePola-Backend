import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { DeliveryMethod as M } from '../../delivery/enums/delivery-method.enum.js';
import { DeliveryService } from '../../delivery/services/delivery.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { DeliveredDto, OrderFilterDto } from '../dtos/orders.dto.js';
import { ProofType, SuborderStatus as S } from '../enums/orders.enums.js';
import type { Delivery } from '../models/orders.models.js';
import { type FullOrder, OrdersRepository, type Parcel } from '../repository/orders.repository.js';
import { checkMove, checkSellerCancel, returnUntil } from '../validators/order-rules.js';
import { colomboTime, OrderStepsService } from './order-steps.service.js';
import { OrderViewsService } from './order-views.service.js';

/** What a seller does with their own parcels (4.2, ORD-02, DEL-05 to DEL-08). */
@Injectable()
export class SellerOrdersService {
  constructor(
    private readonly orders: OrdersRepository, private readonly steps: OrderStepsService, private readonly views: OrderViewsService, private readonly sellers: ApplicationsService, private readonly stores: StoresService,
    private readonly delivery: DeliveryService, private readonly storage: StorageService, private readonly limit: RateLimitService,
  ) {}

  async list(userId: string, f: OrderFilterDto) {
    const storeId = await this.storeOf(userId);
    const [rows, total] = await this.orders.ofStore(storeId, f);
    const orders = [];
    for (const s of rows) orders.push((await this.orders.byId(s.orderId))!);
    return { ...paged(await this.views.forSeller(await this.orders.full(orders), storeId), total, f), counts: await this.orders.counts(storeId) };
  }
  async one(userId: string, id: string) { const { o, storeId } = await this.find(userId, id); return (await this.views.forSeller([o], storeId))[0]; }

  accept(userId: string, id: string) {
    return this.act(userId, id, async (o, p) => {
      await this.steps.move(p, S.Preparing, userId);
      await this.steps.tell(o, p, E.ParcelAccepted, { ready: p.readyBy });
    });
  }
  reject(userId: string, id: string, reason: string) {
    return this.act(userId, id, async (o, p) => {
      if (p.status !== S.Placed) throw this.status(p);
      await this.steps.cancelPaid(o, p, userId, reason);
    });
  }
  ready(userId: string, id: string) {
    return this.act(userId, id, async (o, p) => {
      if (p.delivery.method !== M.Pickup) throw this.status(p);
      await this.steps.move(p, S.ReadyForPickup, userId);
      await this.orders.updateDelivery(p.id, { readyAt: new Date() });
      const [place] = await this.stores.pickupPlaces([p.delivery.pickupLocationId!]);
      await this.steps.tell(o, p, E.ParcelReady, { place: `${place.name}, ${place.address}` });
    });
  }
  send(userId: string, id: string, trackingNumber?: string) {
    return this.act(userId, id, async (o, p) => {
      const { method, courierId } = p.delivery;
      if (method === M.Pickup) throw this.status(p);
      if (method === M.Courier && !trackingNumber) throw new BadRequestException({ code: 'TRACKING_MISSING', message: 'Enter the tracking number of the courier.' });
      await this.steps.move(p, S.OutForDelivery, userId);
      const tracking = method === M.Courier ? trackingNumber! : '';
      if (tracking) await this.orders.updateDelivery(p.id, { trackingNumber: tracking });
      const courier = (await this.delivery.couriers(true)).find((c) => c.id === courierId)?.name ?? '';
      await this.steps.tell(o, p, E.ParcelSent, { tracking, courier }, true);
    });
  }
  failed(userId: string, id: string, reason: string) {
    return this.act(userId, id, async (o, p) => {
      await this.steps.move(p, S.DeliveryFailed, userId, reason);
      await this.orders.updateDelivery(p.id, { failedAttempts: p.delivery.failedAttempts + 1 });
      await this.steps.tell(o, p, E.ParcelFailed, { reason });
    });
  }

  /** Starts the return period (D4). */
  async delivered(userId: string, id: string, dto: DeliveredDto) {
    const proofs = [dto.code, dto.receivedBy, dto.fileKey].filter(Boolean).length;
    if (proofs !== 1) throw new BadRequestException({ code: 'ONE_PROOF', message: 'Give one proof: the customer\'s code, a photo, or the name of the receiver.' });
    const { p } = await this.find(userId, id);
    checkMove(p.status, S.Delivered);
    if (p.delivery.method === M.Pickup && !dto.code) throw new BadRequestException({ code: 'CODE_NEEDED', message: 'Ask the customer for the pickup code.' });
    if (dto.code) {
      // Four digits are easy to guess, so only a few tries are allowed.
      await this.limit.hit(`delivery-code:${id}`, 5, 15 * 60);
      if (dto.code !== p.delivery.code) throw new BadRequestException({ code: 'WRONG_CODE', message: 'This code is not right.' });
    }
    const key = dto.fileKey ? await this.storage.save('private', `proofs/${id}`, { by: userId, key: dto.fileKey }, 'image') : null;
    try {
      return await this.act(userId, id, async (o, p) => {
        const now = new Date();
        const until = returnUntil(p.items, now);
        await this.steps.move(p, S.Delivered, userId, null, { deliveredAt: now, returnUntil: until, cancelRequestedAt: null, cancelRequestReason: null });
        const proof: Partial<Delivery> = dto.code ? { proofType: ProofType.Code } : key ? { proofType: ProofType.Photo, proofFileKey: key } : { proofType: ProofType.Name, receivedBy: dto.receivedBy! };
        await this.orders.updateDelivery(p.id, proof);
        await this.steps.earn(o, p, until);
        await this.steps.tell(o, p, E.ParcelDelivered, { until: colomboTime(until) });
      });
    } catch (e) {
      await this.storage.remove('private', key);
      throw e;
    }
  }

  cancel(userId: string, id: string, reason: string) {
    return this.act(userId, id, async (o, p) => {
      if (p.status === S.Placed) throw this.status(p); // use "reject"
      checkSellerCancel(p, p.delivery);
      await this.steps.cancelPaid(o, p, userId, reason);
    });
  }
  refuseCancel(userId: string, id: string, reason: string) {
    return this.act(userId, id, async (o, p) => {
      if (!p.cancelRequestedAt || p.status === S.Cancelled) throw new ConflictException({ code: 'NOT_ASKED', message: 'The customer did not ask to cancel.' });
      await this.orders.updateParcel(p.id, { cancelRequestedAt: null, cancelRequestReason: null });
      await this.steps.tell(o, p, E.CancelRefused, { reason });
    });
  }
  async proof(userId: string, id: string) {
    const key = (await this.find(userId, id)).p.delivery.proofFileKey;
    if (!key) throw new NotFoundException({ code: 'NO_PHOTO', message: 'There is no photo.' });
    return this.storage.privateLink(key);
  }

  async find(userId: string, id: string) {
    const storeId = await this.storeOf(userId);
    const s = await this.orders.parcel(id);
    if (!s || s.storeId !== storeId || !s.placedAt) throw new NotFoundException({ code: 'ORDER_NOT_FOUND', message: 'This order does not exist.' });
    const [o] = await this.orders.full([(await this.orders.byId(s.orderId))!]);
    return { o, p: o.parcels.find((p) => p.id === id)!, storeId };
  }
  private async act(userId: string, id: string, work: (o: FullOrder, p: Parcel) => Promise<void>) {
    await this.find(userId, id);
    await this.steps.changeParcel(id, work);
    return this.one(userId, id);
  }
  private async storeOf(userId: string) { return this.stores.idOf(await this.sellers.approvedBusinessId(userId)); }
  private status(p: Parcel) { return new ConflictException({ code: 'STATUS', message: 'This is not possible with the current status.', status: p.status }); }
}
