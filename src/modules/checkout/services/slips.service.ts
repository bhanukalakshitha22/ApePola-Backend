import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import type { SlipFilterDto } from '../../payments/dtos/payments.dto.js';
import { PaymentStatus, PayMethod, SlipStatus } from '../../payments/enums/payments.enums.js';
import { type BankSlip, type Payment, PaymentRecordsService } from '../../payments/services/payment-records.service.js';
import { UsersService } from '../../users/services/users.service.js';
import { CheckoutService } from './checkout.service.js';

/** Bank transfers with a slip (PAY-01, PAY-06). */
@Injectable()
export class SlipsService {
  constructor(
    private readonly checkout: CheckoutService, private readonly orders: OrdersService, private readonly payments: PaymentRecordsService, private readonly storage: StorageService,
    private readonly notifications: NotificationsService, private readonly audit: AuditLogsService, private readonly tx: TransactionService, private readonly users: UsersService,
  ) {}

  /** The stock stays held while finance checks the slip. */
  async upload(userId: string, number: string, fileKey: string) {
    if (!this.checkout.methods().bank) throw new ServiceUnavailableException({ code: 'METHOD_OFF', message: 'This payment method is not possible now.' });
    const { id } = await this.orders.one(userId, number);
    const key = await this.storage.save('private', `slips/${id}`, { by: userId, key: fileKey }, 'document');
    try {
      await this.tx.run(async () => {
        const order = await this.orders.startPaying(userId, number, PayMethod.Bank);
        const p = await this.payments.start({ orderId: id }, userId, PayMethod.Bank, order.total);
        await this.payments.update(p.id, { status: PaymentStatus.Checking });
        await this.payments.addSlip(p.id, key);
        await this.orders.waitForCheck(id);
      });
    } catch (e) {
      await this.storage.remove('private', key);
      throw e;
    }
    return this.payments.ofOrder(id);
  }

  // ---- finance ----
  async list(f: SlipFilterDto) {
    const [slips, total] = await this.payments.slips(f.status, (f.page - 1) * f.size, f.size);
    const payments = await this.payments.byIds(slips.map((s) => s.paymentId));
    const items = [];
    for (const { fileKey: _k, ...s } of slips) {
      const p = payments.find((x) => x.id === s.paymentId)!;
      // The name helps to find the transfer in the bank account.
      const customer = { name: (await this.users.find(p.userId))!.name };
      const reviewer = s.reviewedBy && ((await this.users.find(s.reviewedBy))?.name ?? null);
      items.push({ ...s, payment: p.reference, amount: p.amount, customer, reviewer, ...(await this.orders.briefOf(p.orderId!)) });
    }
    return paged(items, total, f);
  }
  async file(id: string) {
    const s = await this.payments.slip(id);
    if (!s) throw this.missing();
    return this.storage.privateLink(s.fileKey);
  }
  /** Only after the money is really in ApePola's bank account. */
  approve(by: string, id: string, bankReference: string) {
    return this.decide(by, id, 'approve', async (s, p) => {
      if (await this.payments.referenceUsed(bankReference)) throw new ConflictException({ code: 'REFERENCE_USED', message: 'This bank reference was already used for another payment.' });
      await this.payments.updateSlip(s.id, { status: SlipStatus.Approved, bankReference, reviewedBy: by, reviewedAt: new Date() });
      await this.checkout.finish(p, {}, new Date());
    }, bankReference);
  }
  /** The customer gets 24 hours to send a better slip. */
  reject(by: string, id: string, reason: string) {
    return this.decide(by, id, 'reject', async (s, p) => {
      await this.payments.updateSlip(s.id, { status: SlipStatus.Rejected, reason, reviewedBy: by, reviewedAt: new Date() });
      await this.payments.update(p.id, { status: PaymentStatus.Failed });
      const number = await this.orders.slipRefused(p.orderId!);
      await this.notifications.notify(p.userId, E.SlipRejected, { number, reason });
    }, reason);
  }
  private decide(by: string, id: string, action: string, work: (s: BankSlip, p: Payment) => Promise<void>, note: string) {
    return this.tx.run(async () => {
      const s = await this.payments.lockedSlip(id);
      if (!s) throw this.missing();
      const p = (await this.payments.locked(s.paymentId))!;
      if (p.userId === by) throw new ForbiddenException({ code: 'OWN_PAYMENT', message: 'Someone else must check your own payment.' });
      if (s.status !== SlipStatus.Waiting) throw new ConflictException({ code: 'STATUS', message: 'Someone already decided about this slip.', status: s.status });
      await work(s, p);
      await this.audit.record(by, `slip.${action}`, 'payment', p.id, note);
      const { fileKey: _k, ...after } = (await this.payments.slip(id))!;
      return after;
    });
  }
  private missing() { return new NotFoundException({ code: 'SLIP_NOT_FOUND', message: 'This slip does not exist.' }); }
}
