import { Injectable } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import type { DirectoryDto, ProfileDto } from '../dtos/b2b.dto.js';
import { BusinessType } from '../enums/b2b.enums.js';
import { B2bRepository } from '../repository/b2b.repository.js';
import { AccessService } from './access.service.js';
import { OffersService } from './offers.service.js';

/** Finding businesses (B2B-04, B2B-05). */
@Injectable()
export class DirectoryService {
  constructor(private readonly b2b: B2bRepository, private readonly access: AccessService, private readonly offers: OffersService) {}

  async search(userId: string, f: DirectoryDto) {
    const rows = await this.b2b.search(f, await this.access.mineActive(userId));
    return paged(rows.map((r) => this.access.card(r)), rows[0]?.total ?? 0, f);
  }
  async one(userId: string, id: string) {
    const me = await this.access.mineActive(userId);
    if (me !== id && (await this.access.stop(me, id)) === 'NOT_AVAILABLE') throw this.access.missing();
    const card = (await this.access.cards([id])).get(id);
    if (!card) throw this.access.missing();
    return { ...card, offers: await this.offers.forOthers(id) };
  }
  async profile(userId: string) {
    const businessId = await this.access.mine(userId);
    const p = await this.b2b.profile(businessId);
    return { businessId, type: p?.type ?? BusinessType.Other, about: p?.about ?? null, isActive: await this.access.isActive(businessId) };
  }
  async saveProfile(userId: string, d: ProfileDto) {
    await this.b2b.saveProfile({ businessId: await this.access.mine(userId), type: d.type, about: d.about ?? null });
    return this.profile(userId);
  }
}
