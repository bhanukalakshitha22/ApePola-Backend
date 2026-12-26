import { ConflictException, Injectable, Logger, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { DeliveryMethod } from '../../delivery/enums/delivery-method.enum.js';
import { DeliveryService } from '../../delivery/services/delivery.service.js';
import { cents, money } from '../../products/services/prices.js';
import type { ClaimFilterDto, ClaimPaidDto, StaffReturnFilterDto, SupportDecisionDto } from '../dtos/returns.dto.js';
import { ClaimStatus, Fault, ReturnAnswer as A, ReturnOutcome as O, ReturnStatus as S } from '../enums/returns.enums.js';
import type { CourierClaim } from '../models/returns.models.js';
import { ReturnsRepository } from '../repository/returns.repository.js';
import { ReturnStepsService } from './return-steps.service.js';
import { ReturnViewsService } from './return-views.service.js';

/** Support decides when the shop refuses or does not answer (RET-02, D5, RET-08). */
@Injectable()
export class ReturnSupportService {
  private readonly log = new Logger(ReturnSupportService.name);
  constructor(private readonly returns: ReturnsRepository, private readonly steps: ReturnStepsService, private readonly views: ReturnViewsService, private readonly delivery: DeliveryService, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}

  async list(f: StaffReturnFilterDto) { const [rows, total] = await this.returns.list(f); return { ...paged(await this.views.many(rows), total, f), counts: await this.returns.counts() }; }
  async one(id: string) {
    const r = await this.returns.byId(id);
    if (!r) throw this.steps.missing();
    return { ...(await this.views.many([r]))[0], people: await this.views.people(r), claim: (await this.returns.claimsOf([id])).at(0) ?? null };
  }
  async decide(by: string, id: string, d: SupportDecisionDto) {
    const who = { id: by, as: 'staff' as const };
    const no = (code: string, message: string) => new UnprocessableEntityException({ code, message });
    await this.steps.change(id, () => true, async (c) => {
      this.steps.notMine(by, c);
      if (!c.r.supportSince) throw this.steps.wrong(c.r);
      if (!d.text) throw no('REASON_NEEDED', 'Write the reason of the decision.');
      await this.audit.record(by, `return.${d.decision}`, 'return', id, d.text);
      if (d.decision === A.Refuse) {
        if (c.r.status === S.ItemReceived) throw no('ITEM_RECEIVED', 'The shop has the product back, so the customer must get money or a new product.');
        await this.steps.close(c, S.Closed, O.Refused, who, 'refused', { fault: d.fault ?? null, amount: '0', deliveryAmount: '0', withDelivery: false, sellerProducts: '0' }, d.text);
        for (const u of [c.o.userId, c.ownerId]) await this.steps.tell(u, c.r, 'refused', d.text);
        return;
      }
      // The seller is responsible, unless the seller proves something else (D5).
      const fault = d.fault ?? Fault.Seller;
      if (fault === Fault.Customer) throw no('FAULT', 'When the customer caused it, refuse the return.');
      if (d.decision === A.Replace) {
        if (fault !== Fault.Seller) throw no('FAULT', 'When the courier caused it, choose a refund.');
        await this.steps.replace(c, d, who);
        return this.steps.tell(c.ownerId, c.r, 'answer', d.text);
      }
      const sendBack = !!d.sendBack && c.r.status !== S.ItemReceived;
      if (fault === Fault.Courier) {
        if (c.p.delivery.method !== DeliveryMethod.Courier) throw no('NO_COURIER', 'No courier brought this parcel.');
        if (sendBack) throw no('SEND_BACK', 'When ApePola pays, the product is not sent back.');
        if (!(await this.returns.files([id])).some((f) => f.bySeller)) throw no('PROOF_NEEDED', 'The shop did not send a proof against the courier.');
        const x = await this.steps.parts(c, d);
        if (x.amount + x.deliveryAmount) await this.returns.addClaim({ returnId: id, courierId: c.p.delivery.courierId, claimedAmount: money(x.amount + x.deliveryAmount) });
      }
      await this.steps.refund(c, { ...d, sendBack }, who, fault, false);
      if (sendBack) await this.steps.tell(c.ownerId, c.r, 'answer', d.text);
    });
    return this.one(id);
  }

  // ---- money from the courier ----
  async claims(f: ClaimFilterDto) {
    const [rows, total] = await this.returns.claims(f);
    const couriers = await this.delivery.couriers(true);
    const items = [];
    for (const c of rows) items.push({ ...c, number: (await this.returns.byId(c.returnId))!.number, courier: couriers.find((x) => x.id === c.courierId)?.name ?? null });
    return paged(items, total, f);
  }
  claimPaid(by: string, id: string, d: ClaimPaidDto) {
    return this.claim(by, id, 'received', `${d.amount.toFixed(2)} ${d.reference}`, (c) => {
      if (cents(d.amount) > cents(c.claimedAmount)) throw new UnprocessableEntityException({ code: 'AMOUNT', message: 'This is more than the claim.' });
      return { status: ClaimStatus.Received, receivedAmount: d.amount.toFixed(2), reference: d.reference };
    });
  }
  claimLost(by: string, id: string, reason: string) { return this.claim(by, id, 'given_up', reason, () => ({ status: ClaimStatus.GivenUp, note: reason })); }
  private claim(by: string, id: string, what: string, note: string, change: (c: CourierClaim) => Partial<CourierClaim>) {
    return this.tx.run(async () => {
      const c = await this.returns.lockedClaim(id);
      if (!c) throw new NotFoundException({ code: 'CLAIM_NOT_FOUND', message: 'This claim does not exist.' });
      if (c.status !== ClaimStatus.Open) throw new ConflictException({ code: 'STATUS', message: 'This claim is closed.', status: c.status });
      await this.returns.updateClaim(id, { ...change(c), handledBy: by, closedAt: new Date() });
      await this.audit.record(by, `courier_claim.${what}`, 'courier_claim', id, note);
    });
  }

  // ---- the clock ----
  async run() {
    const who = { id: null, as: 'system' as const };
    const each = async (ids: string[], work: (id: string) => Promise<void>) => { for (const id of ids) await work(id).catch((e) => this.log.error(`Return ${id}`, e instanceof Error ? e.stack : String(e))); };
    const late = (step: string) => (id: string) => this.steps.change(id, () => true, async (c) => {
      // Somebody may have answered a moment ago.
      if (c.r.supportSince || (step === 'no_answer' && c.r.status !== S.Requested)) return;
      await this.steps.toSupport(c, who, step);
    });
    await each(await this.returns.notAnswered(), late('no_answer'));
    await each(await this.returns.quiet(), late('quiet'));
    await each(await this.returns.replaced(), (id) => this.steps.change(id, () => true, async (c) => { if (!c.r.supportSince) await this.steps.close(c, S.Closed, O.Replace, who, 'replacement_received'); }));
  }
}
