import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { GeoService } from '../../geo/services/geo.service.js';
import type { AddressDto } from '../dtos/users.dto.js';
import { AddressesRepository } from '../repository/addresses.repository.js';

const MAX = 20;

/** Several delivery addresses, always with exactly one default (AUTH-05). */
@Injectable()
export class AddressesService {
  constructor(private readonly addresses: AddressesRepository, private readonly geo: GeoService, private readonly tx: TransactionService) {}
  async list(userId: string) { return (await this.addresses.of(userId)).map(({ userId: _u, createdAt: _c, ...a }) => a); }

  async one(userId: string, id: string) {
    const a = await this.addresses.one(userId, id);
    if (!a) throw this.missing();
    return a;
  }

  async save(userId: string, dto: AddressDto, id?: string) {
    await this.geo.checkDistrict(dto.districtId);
    return this.tx.run(async () => {
      await this.tx.lock(`addresses:${userId}`);
      const mine = await this.addresses.of(userId);
      const old = id ? mine.find((a) => a.id === id) : undefined;
      if (id && !old) throw this.missing();
      if (!id && mine.length >= MAX) throw new ConflictException({ code: 'TOO_MANY_ADDRESSES', message: `You can save up to ${MAX} addresses.` });
      const isDefault = !!dto.isDefault || !!old?.isDefault || !mine.length;
      if (isDefault) await this.addresses.clearDefault(userId);
      await this.addresses.save({ ...dto, ...(id && { id }), userId, isDefault });
      return this.list(userId);
    });
  }
  remove(userId: string, id: string) {
    return this.tx.run(async () => {
      await this.tx.lock(`addresses:${userId}`);
      const a = await this.addresses.one(userId, id);
      if (!a) throw this.missing();
      await this.addresses.remove(userId, id);
      const next = a.isDefault && (await this.addresses.of(userId))[0];
      if (next) await this.addresses.save({ ...next, isDefault: true });
      return this.list(userId);
    });
  }
  private missing() { return new NotFoundException({ code: 'ADDRESS_NOT_FOUND', message: 'This address does not exist.' }); }
}
