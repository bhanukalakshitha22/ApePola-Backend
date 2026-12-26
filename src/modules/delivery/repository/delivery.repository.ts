import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { Courier, StoreCourier, StoreDeliveryArea, StoreDeliverySettings } from '../models/delivery.models.js';

@Injectable()
export class DeliveryRepository extends BaseRepository<Courier> {
  constructor(tx: TransactionService) { super(tx, Courier); }
  private get m() { return this.tx.manager; }

  couriers() { return this.repo.find({ order: { name: 'ASC' } }); }
  courier(id: string) { return this.repo.findOneBy({ id }); }
  saveCourier(c: Partial<Courier>) { return this.repo.save(c); }

  settings(storeIds: string[]) { return this.m.findBy(StoreDeliverySettings, { storeId: In(storeIds) }); }
  areas(storeIds: string[]) { return this.m.find(StoreDeliveryArea, { where: { storeId: In(storeIds) }, order: { districtId: 'ASC' } }); }
  storeCouriers(storeIds: string[]) { return this.m.findBy(StoreCourier, { storeId: In(storeIds) }); }
  async shopsOfCouriers() {
    const rows: { id: string; n: string }[] = await this.m.createQueryBuilder(StoreCourier, 'c').innerJoin(StoreDeliverySettings, 's', 's.storeId = c.storeId AND s.courierEnabled').select('c.courierId', 'id').addSelect('count(*)', 'n').groupBy('c.courierId').getRawMany();
    return new Map(rows.map((r) => [r.id, Number(r.n)]));
  }
  async save(s: StoreDeliverySettings, areas: StoreDeliveryArea[], courierIds: string[]) {
    await this.m.upsert(StoreDeliverySettings, s, ['storeId']);
    await this.m.delete(StoreDeliveryArea, { storeId: s.storeId });
    if (areas.length) await this.m.insert(StoreDeliveryArea, areas);
    await this.m.delete(StoreCourier, { storeId: s.storeId });
    if (courierIds.length) await this.m.insert(StoreCourier, courierIds.map((courierId) => ({ storeId: s.storeId, courierId })));
  }
}
