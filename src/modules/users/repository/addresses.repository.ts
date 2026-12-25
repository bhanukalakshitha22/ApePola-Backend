import { Injectable } from '@nestjs/common';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { Address } from '../models/address.model.js';

@Injectable()
export class AddressesRepository extends BaseRepository<Address> {
  constructor(tx: TransactionService) { super(tx, Address); }
  of(userId: string) { return this.repo.find({ where: { userId }, order: { isDefault: 'DESC', createdAt: 'DESC' } }); }
  one(userId: string, id: string) { return this.repo.findOneBy({ userId, id }); }
  save(a: Partial<Address>) { return this.repo.save(a); }
  clearDefault(userId: string) { return this.repo.update({ userId, isDefault: true }, { isDefault: false }); }
  remove(userId: string, id: string) { return this.repo.delete({ userId, id }); }
}
