import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { rating } from '../../../common/ratings.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService, type Upload } from '../../../services/storage/storage.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import type { PickupDto, StoreFilterDto, UpdateStoreDto } from '../dtos/stores.dto.js';
import type { Badge } from '../enums/badge.enum.js';
import type { Store, Texts } from '../models/store.model.js';
import { StoresRepository } from '../repository/stores.repository.js';

/** Other modules know a shop only by its business. */
@Injectable()
export class StoresService {
  constructor(private readonly stores: StoresRepository, private readonly geo: GeoService, private readonly storage: StorageService, private readonly tx: TransactionService) {}

  // ---- used by other modules ----
  async idOf(businessId: string) { return (await this.need(businessId)).id; }
  async businessOf(storeId: string) { return (await this.stores.byId(storeId))!.businessId; }
  async exists(businessId: string) { return !!(await this.stores.ofBusiness(businessId)); }

  /** Also shops that customers cannot see any more, for old orders. */
  async names(ids: string[]) { return (await this.stores.byIds(ids)).map((s) => ({ id: s.id, businessId: s.businessId, slug: s.slug, name: s.name, isActive: s.isActive })); }
  /** For the reviews module (REV-02). */
  async addRating(storeId: string, n: 1 | -1, stars: number) { await this.stores.addRating(storeId, n, n * stars); }
  pickupLocations(storeIds: string[]) { return this.stores.pickupsOf(storeIds); }
  async pickupPlaces(ids: string[]) { return (await this.stores.pickupsByIds(ids)).map((p) => ({ id: p.id, name: p.name, address: p.address, districtId: p.districtId, openingHours: p.openingHours })); }

  // ---- pickup places (DEL-01) ----
  async savePickup(storeId: string, d: PickupDto, id?: string) {
    await this.geo.checkDistrict(d.districtId);
    await this.tx.run(async () => {
      await this.tx.lock(`pickups:${storeId}`);
      const mine = await this.stores.pickups(storeId);
      if (id && !mine.some((p) => p.id === id)) throw this.noPlace();
      if (!id && mine.length >= 10) throw new ConflictException({ code: 'TOO_MANY_PLACES', message: 'You can have up to 10 pickup places.' });
      await this.stores.savePickup({ ...(id && { id }), storeId, name: d.name, address: d.address, districtId: d.districtId, openingHours: d.openingHours ?? null });
    });
    return this.pickups(storeId);
  }
  removePickup(storeId: string, id: string) {
    return this.tx.run(async () => {
      await this.tx.lock(`pickups:${storeId}`);
      const mine = await this.stores.pickups(storeId);
      if (!mine.some((p) => p.id === id)) throw this.noPlace();
      if (mine.length === 1) throw new ConflictException({ code: 'LAST_PLACE', message: 'Keep at least one place. You can turn pickup off in the delivery settings.' });
      await this.stores.removePickup(id);
    });
  }
  private noPlace() { return new NotFoundException({ code: 'PLACE_NOT_FOUND', message: 'This pickup place does not exist.' }); }

  /** The shop as written in the application. Customers cannot see it yet. */
  async saveDraft(businessId: string, d: { name: string; description: Texts; districtId: number; pickup: PickupDto }) {
    await this.geo.checkDistrict(d.pickup.districtId);
    const old = await this.stores.ofBusiness(businessId);
    const store = await this.stores.save({ ...(old && { id: old.id }), businessId, name: d.name, description: d.description, districtId: d.districtId, ...(old && old.districtId !== d.districtId && { townId: null }) });
    const [pickup] = await this.stores.pickups(store.id);
    await this.stores.savePickup({ ...(pickup && { id: pickup.id }), storeId: store.id, name: d.pickup.name, address: d.pickup.address, districtId: d.pickup.districtId, openingHours: d.pickup.openingHours ?? null });
  }

  /** The only place that shows or hides a shop. The first time, it also gets its permanent link and QR code. */
  async setVerification(businessId: string, active: boolean, badge: Badge) {
    const s = await this.stores.ofBusiness(businessId);
    if (!s) return;
    const links = active && !s.slug ? { slug: await this.newSlug(s.name), qrCode: randomBytes(6).toString('base64url') } : {};
    await this.stores.update(s.id, { isActive: active, badge, ...links });
  }

  async mine(businessId: string) {
    const s = await this.need(businessId);
    return { ...this.view(s), isActive: s.isActive, qrCode: s.qrCode, pickupLocations: await this.pickups(s.id) };
  }
  async update(businessId: string, dto: UpdateStoreDto) {
    const s = await this.need(businessId);
    if (dto.townId) await this.geo.checkTown(dto.townId, s.districtId);
    const change = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
    if (dto.description) change.description = { ...s.description, ...JSON.parse(JSON.stringify(dto.description)) };
    if (Object.keys(change).length) await this.stores.update(s.id, change);
    return this.mine(businessId);
  }
  async setImage(businessId: string, kind: 'logo' | 'cover', file: Upload) {
    const s = await this.need(businessId);
    const field = kind === 'logo' ? 'logoKey' : 'coverKey';
    const key = await this.storage.save('public', `stores/${s.id}`, file, 'image');
    await this.stores.update(s.id, { [field]: key });
    await this.storage.remove('public', s[field]);
    return this.mine(businessId);
  }

  // ---- public ----
  async search(f: StoreFilterDto) { const [rows, total] = await this.stores.search(f); return paged(rows.map((s) => this.view(s)), total, f); }
  async bySlug(slug: string) {
    const s = await this.stores.publicBySlug(slug);
    if (!s) throw new NotFoundException({ code: 'STORE_NOT_FOUND', message: 'This shop is not on ApePola.' });
    return { ...this.view(s), pickupLocations: await this.pickups(s.id), qrCode: s.qrCode, since: s.createdAt };
  }
  /** Null means: open the list of stores (SEL-16). */
  async byQr(code: string) { return { slug: (await this.stores.publicByQr(code))?.slug ?? null }; }

  private async pickups(storeId: string) { return (await this.stores.pickups(storeId)).map(({ storeId: _s, createdAt: _c, removedAt: _r, ...p }) => p); }
  private view(s: Store) {
    return { id: s.id, slug: s.slug, name: s.name, description: s.description, districtId: s.districtId, townId: s.townId, badge: s.badge, rating: rating(s), isClosed: s.isClosed, openingHours: s.openingHours, logoUrl: this.storage.publicUrl(s.logoKey), coverUrl: this.storage.publicUrl(s.coverKey) };
  }
  private async need(businessId: string) {
    const s = await this.stores.ofBusiness(businessId);
    if (!s) throw new NotFoundException({ code: 'NO_STORE', message: 'This business has no public shop.' });
    return s;
  }
  private async newSlug(name: string) {
    await this.tx.lock('store-slug');
    // A name with only Sinhala or Tamil letters gives no Latin letters, so it gets a short random ending.
    const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || `shop-${randomBytes(3).toString('hex')}`;
    for (let n = 1; ; n++) {
      const slug = n === 1 ? base : `${base}-${n}`;
      if (!(await this.stores.slugUsed(slug))) return slug;
    }
  }
}
