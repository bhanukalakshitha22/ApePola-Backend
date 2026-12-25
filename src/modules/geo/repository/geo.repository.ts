import { Injectable } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { District, Province, Town } from '../models/geo.models.js';

@Injectable()
export class GeoRepository {
  constructor(private readonly tx: TransactionService) {}
  provinces() { return this.tx.manager.find(Province, { order: { id: 'ASC' } }); }
  districts() { return this.tx.manager.find(District, { order: { id: 'ASC' } }); }
  towns() { return this.tx.manager.find(Town, { order: { id: 'ASC' } }); }
  async nextTownId() { return Number((await this.tx.manager.query(`SELECT nextval('town_number') AS id`))[0].id); }
  addTown(t: Town) { return this.tx.manager.insert(Town, t); }
  updateTown(id: number, names: Pick<Town, 'nameEn' | 'nameSi' | 'nameTa'>) { return this.tx.manager.update(Town, { id }, names); }
  hasTown(id: number, districtId: number) { return this.tx.manager.existsBy(Town, { id, districtId }); }
  hasDistrict(id: number) { return this.tx.manager.existsBy(District, { id }); }
}
