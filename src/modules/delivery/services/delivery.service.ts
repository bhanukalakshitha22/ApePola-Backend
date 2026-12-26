import { BadRequestException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import { StoresService } from '../../stores/services/stores.service.js';
import type { CourierDto, DeliverySettingsDto } from '../dtos/delivery.dto.js';
import { DeliveryMethod as M } from '../enums/delivery-method.enum.js';
import type { Courier, StoreDeliverySettings } from '../models/delivery.models.js';
import { DeliveryRepository } from '../repository/delivery.repository.js';

export type DeliveryOption = { key: string; method: M; name: string | null; charge: string; normalCharge: string; time: string | null; courierId: string | null; pickup: { id: string; name: string; address: string; districtId: number; openingHours: unknown } | null };
type Shop = { id: string; districtId: number; productsTotal: number };
const num = (v: string | number) => Number(v).toFixed(2);

@Injectable()
export class DeliveryService {
  constructor(private readonly delivery: DeliveryRepository, private readonly stores: StoresService, private readonly geo: GeoService, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  // ---- the seller's settings (DEL-02, DEL-03) ----
  async settings(storeId: string) {
    const [s] = await this.delivery.settings([storeId]);
    const areas = await this.delivery.areas([storeId]);
    const chosen = await this.delivery.storeCouriers([storeId]);
    const d = s ?? this.first(storeId);
    return {
      own: { enabled: d.ownEnabled, freeAbove: d.freeAbove, areas: areas.map((a) => ({ districtId: a.districtId, charge: a.charge, time: a.timeText })) },
      courier: { enabled: d.courierEnabled, courierIds: chosen.map((c) => c.courierId) }, pickup: { enabled: d.pickupEnabled },
    };
  }
  /** The same settings, for the public page of the shop. The charge of a courier depends on the district, so only the lowest is given here. */
  async ways(storeId: string) {
    const { own, courier, pickup } = await this.settings(storeId);
    const couriers = await this.couriers();
    return { own: { ...own, areas: own.enabled ? own.areas : [] }, couriers: courier.enabled ? couriers.filter((c) => courier.courierIds.includes(c.id)).map((c) => ({ name: c.name, fromCharge: c.sameDistrictCharge })) : [], pickup: pickup.enabled };
  }
  async saveSettings(storeId: string, dto: DeliverySettingsDto) {
    const stop = (code: string, message: string) => { throw new UnprocessableEntityException({ code, message }); };
    if (dto.own.enabled && !dto.own.areas.length) stop('AREA_MISSING', 'Add at least one district for your own delivery.');
    if (dto.courier.enabled && !dto.courier.courierIds.length) stop('COURIER_MISSING', 'Choose at least one courier.');
    if (!dto.own.enabled && !dto.courier.enabled && !dto.pickup.enabled) stop('NO_DELIVERY', 'Offer at least one way to get the products.');
    for (const a of dto.own.areas) await this.geo.checkDistrict(a.districtId);
    const known = (await this.delivery.couriers()).map((c) => c.id);
    if (dto.courier.courierIds.some((id) => !known.includes(id))) throw this.missingCourier();
    await this.tx.run(() => this.delivery.save(
      { storeId, ownEnabled: dto.own.enabled, freeAbove: dto.own.freeAbove == null ? null : num(dto.own.freeAbove), courierEnabled: dto.courier.enabled, pickupEnabled: dto.pickup.enabled },
      dto.own.areas.map((a) => ({ storeId, districtId: a.districtId, charge: num(a.charge), timeText: a.time })), dto.courier.courierIds));
    return this.settings(storeId);
  }

  // ---- what a customer can choose ----
  /** For each shop, all ways to get the products to this district (CHK-02, CHK-05). Without a district, only pickup. */
  async options(shops: Shop[], districtId: number | null): Promise<Map<string, DeliveryOption[]>> {
    const ids = shops.map((s) => s.id);
    const settings = await this.delivery.settings(ids);
    const areas = await this.delivery.areas(ids);
    const chosen = await this.delivery.storeCouriers(ids);
    const couriers = await this.delivery.couriers();
    const pickups = await this.stores.pickupLocations(ids);
    const province = await this.geo.provinceOfDistrict();
    return new Map(shops.map((shop) => {
      const s = settings.find((x) => x.storeId === shop.id) ?? this.first(shop.id);
      const list: DeliveryOption[] = [];
      const area = s.ownEnabled && areas.find((a) => a.storeId === shop.id && a.districtId === districtId);
      if (area) {
        const free = s.freeAbove != null && shop.productsTotal >= Number(s.freeAbove);
        list.push({ key: 'own', method: M.Own, name: null, charge: free ? '0.00' : area.charge, normalCharge: area.charge, time: area.timeText, courierId: null, pickup: null });
      }
      if (s.courierEnabled && districtId)
        for (const c of couriers.filter((x) => x.isActive && chosen.some((y) => y.storeId === shop.id && y.courierId === x.id))) {
          const [charge, time] = this.courier(c, shop.districtId, districtId, province);
          if (charge == null) continue;
          list.push({ key: `courier:${c.id}`, method: M.Courier, name: c.name, charge, normalCharge: charge, time, courierId: c.id, pickup: null });
        }
      if (s.pickupEnabled)
        for (const p of pickups.filter((x) => x.storeId === shop.id))
          list.push({ key: `pickup:${p.id}`, method: M.Pickup, name: p.name, charge: '0.00', normalCharge: '0.00', time: null, courierId: null, pickup: { id: p.id, name: p.name, address: p.address, districtId: p.districtId, openingHours: p.openingHours } });
      return [shop.id, list];
    }));
  }

  /** All districts where each shop delivers, by itself or with a courier (B2B-19). */
  async reach(shops: Pick<Shop, 'id' | 'districtId'>[]): Promise<Map<string, Set<number>>> {
    const ids = shops.map((s) => s.id);
    const settings = await this.delivery.settings(ids);
    const areas = await this.delivery.areas(ids);
    const chosen = await this.delivery.storeCouriers(ids);
    const couriers = (await this.delivery.couriers()).filter((c) => c.isActive);
    const province = await this.geo.provinceOfDistrict();
    return new Map(shops.map((shop) => {
      const s = settings.find((x) => x.storeId === shop.id) ?? this.first(shop.id);
      const own = s.ownEnabled ? areas.filter((a) => a.storeId === shop.id).map((a) => a.districtId) : [];
      const mine = s.courierEnabled ? couriers.filter((c) => chosen.some((y) => y.storeId === shop.id && y.courierId === c.id)) : [];
      return [shop.id, new Set([...own, ...[...province.keys()].filter((to) => mine.some((c) => this.courier(c, shop.districtId, to, province)[0] != null))])];
    }));
  }
  /** The charge and time, or nothing if this courier does not go there. */
  private courier(c: Courier, from: number, to: number, province: Map<number, number>): [string | null, string | null] {
    const [a, b] = [province.get(from)!, province.get(to)!];
    if (c.provinceIds && !(c.provinceIds.includes(a) && c.provinceIds.includes(b))) return [null, null];
    return from === to ? [c.sameDistrictCharge, c.sameDistrictTime] : a === b ? [c.sameProvinceCharge, c.sameProvinceTime] : [c.islandwideCharge, c.islandwideTime];
  }

  // ---- couriers (DEL-04) ----
  async couriers(all = false) { return (await this.delivery.couriers()).filter((c) => all || c.isActive); }
  /** For the administrator, with the number of shops that offer each courier. */
  async allCouriers() {
    const shops = await this.delivery.shopsOfCouriers();
    return (await this.couriers(true)).map((c) => ({ ...c, shops: shops.get(c.id) ?? 0 }));
  }
  /** Changed charges are used for new orders only. */
  async saveCourier(by: string, dto: CourierDto, id?: string) {
    const old = id ? await this.delivery.courier(id) : null;
    if (id && !old) throw this.missingCourier();
    if ([dto.sameDistrictCharge, dto.sameProvinceCharge, dto.islandwideCharge].every((c) => c == null)) throw new BadRequestException({ code: 'CHARGE_NEEDED', message: 'Give at least one charge, or no customer can choose this courier.' });
    const provinces = new Set((await this.geo.provinceOfDistrict()).values());
    if (dto.provinceIds?.some((p) => !provinces.has(p))) throw new BadRequestException({ code: 'PROVINCE_NOT_FOUND', message: 'Choose provinces from the list.' });
    const charge = (v?: number | null) => (v == null ? null : num(v));
    const row: Partial<Courier> = {
      ...(id && { id }), name: dto.name, sameDistrictCharge: charge(dto.sameDistrictCharge), sameProvinceCharge: charge(dto.sameProvinceCharge), islandwideCharge: charge(dto.islandwideCharge),
      sameDistrictTime: dto.sameDistrictTime ?? null, sameProvinceTime: dto.sameProvinceTime ?? null, islandwideTime: dto.islandwideTime ?? null, provinceIds: dto.provinceIds ?? null, isActive: dto.isActive ?? old?.isActive ?? true,
    };
    return this.tx.run(async () => {
      const saved = await this.delivery.saveCourier(row);
      await this.audit.record(by, `courier.${id ? 'change' : 'add'}`, 'courier', saved.id);
      return this.delivery.courier(saved.id);
    });
  }

  /** A new shop starts with pickup, because every seller gave a pickup place in the application. */
  private first(storeId: string): StoreDeliverySettings { return { storeId, ownEnabled: false, freeAbove: null, courierEnabled: false, pickupEnabled: true }; }
  private missingCourier() { return new NotFoundException({ code: 'COURIER_NOT_FOUND', message: 'This courier does not exist.' }); }
}
