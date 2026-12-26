import { Injectable, type OnModuleInit } from '@nestjs/common';
import { StoresService } from '../../stores/services/stores.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { ApplicationStatus, CheckStatus, type DocumentType } from '../enums/sellers.enums.js';
import type { Business } from '../models/sellers.models.js';
import { SellersRepository } from '../repository/sellers.repository.js';
import { badgeOf, isVerified } from '../validators/application-rules.js';

@Injectable()
export class VerificationService implements OnModuleInit {
  constructor(private readonly sellers: SellersRepository, private readonly stores: StoresService, private readonly users: UsersService) {}

  /** The shop of a suspended owner is hidden, and comes back when the owner can log in again (AUTH-07). */
  onModuleInit() {
    this.users.onSuspension(async (userId) => {
      const mine = await this.sellers.ofOwner(userId);
      const b = mine && (await this.sellers.locked(mine.id)); // an approval at the same moment waits, or is seen here
      if (b) await this.refresh(b);
    });
  }

  /** Call after every change of a status or document. The shop and badge follow at once (SEL-11, SEL-13). */
  async refresh(b: Business) {
    const docs = await this.sellers.documents(b.id);
    const owner = await this.users.find(b.ownerUserId);
    await this.stores.setVerification(b.id, b.status === ApplicationStatus.Approved && isVerified(b.kind, docs) && !owner?.suspendedAt, badgeOf(docs));
  }

  /** The number or name changed, so the old check is not valid any more (SEL-12). */
  async checkAgain(businessId: string, types: DocumentType[]) {
    for (const d of await this.sellers.documents(businessId))
      if (types.includes(d.type) && d.status === CheckStatus.Approved) await this.sellers.updateDocument(d.id, { status: CheckStatus.Pending, reason: null, reviewedBy: null, reviewedAt: null });
  }
}
