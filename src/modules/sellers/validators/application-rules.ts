import { UnprocessableEntityException } from '@nestjs/common';
import { Badge } from '../../stores/enums/badge.enum.js';
import { ApplicationStatus as S, BusinessKind, CheckStatus, DocumentType } from '../enums/sellers.enums.js';

type Doc = { type: DocumentType; status: CheckStatus };

/** The only allowed status changes (SEL-04). */
const next: Record<S, S[]> = {
  [S.Draft]: [S.Submitted],
  [S.Submitted]: [S.UnderReview],
  [S.UnderReview]: [S.Approved, S.Rejected, S.MoreInfo],
  [S.MoreInfo]: [S.Submitted],
  [S.Rejected]: [S.Submitted],
  [S.Approved]: [],
};
export function checkStep(from: S, to: S) {
  if (!next[from].includes(to)) throw new UnprocessableEntityException({ code: 'WRONG_STATUS', message: `An application that is "${from}" cannot become "${to}".` });
}
export const canEdit = (s: S) => [S.Draft, S.MoreInfo, S.Rejected].includes(s);

/** A public shop needs bank proof too. A buyer-only business gets no payouts, so it does not. */
export const requiredDocuments = (kind: BusinessKind, hasStore: boolean) => [DocumentType.Nic, ...(kind === BusinessKind.Registered ? [DocumentType.Br] : []), ...(hasStore ? [DocumentType.BankProof] : [])];

const ok = (docs: Doc[], type: DocumentType) => docs.some((d) => d.type === type && d.status === CheckStatus.Approved);
/** NIC, and also the BR certificate for a registered business (SEL-13). */
export const isVerified = (kind: BusinessKind, docs: Doc[]) => ok(docs, DocumentType.Nic) && (kind === BusinessKind.Individual || ok(docs, DocumentType.Br));
/** Never set by hand (SEL-09). */
export const badgeOf = (docs: Doc[]) => (!ok(docs, DocumentType.Nic) ? Badge.None : ok(docs, DocumentType.Br) ? Badge.Business : Badge.Identity);
