import { Injectable } from '@nestjs/common';
import { StoresService } from '../../stores/services/stores.service.js';
import { ApplicationStatus, CheckStatus, type DocumentType } from '../enums/sellers.enums.js';
import type { Business } from '../models/sellers.models.js';
import { SellersRepository } from '../repository/sellers.repository.js';
import { badgeOf, isVerified } from '../validators/application-rules.js';

@Injectable()
export class VerificationService {
  constructor(private readonly sellers: SellersRepository, private readonly stores: StoresService) {}

  /** Call after every change of a status or document. The shop and badge follow at once (SEL-11, SEL-13). */
  async refresh(b: Business) {
    const docs = await this.sellers.documents(b.id);
    await this.stores.setVerification(b.id, b.status === ApplicationStatus.Approved && isVerified(b.kind, docs), badgeOf(docs));
  }

  /** The number or name changed, so the old check is not valid any more (SEL-12). */
  async checkAgain(businessId: string, types: DocumentType[]) {
    for (const d of await this.sellers.documents(businessId))
      if (types.includes(d.type) && d.status === CheckStatus.Approved) await this.sellers.updateDocument(d.id, { status: CheckStatus.Pending, reason: null, reviewedBy: null, reviewedAt: null });
  }
}
