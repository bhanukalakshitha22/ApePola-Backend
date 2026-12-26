import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { env } from '../../../config/env.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { type Buyer, PayHereService } from '../../../services/payhere/payhere.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { OrdersService } from '../../orders/services/orders.service.js';
import { FinanceAlert as A, PaymentStatus as S, PayMethod } from '../../payments/enums/payments.enums.js';
import { type Payment, PaymentRecordsService } from '../../payments/services/payment-records.service.js';
import { RefundsService } from '../../payments/services/refunds.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { SubscriptionService } from '../../subscription/services/subscription.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { PayerDto, PayOrderDto } from '../dtos/checkout.dto.js';

const bankAccount = () => (env.BANK_ACCOUNT_NUMBER ? { bank: env.BANK_NAME, branch: env.BANK_BRANCH, accountName: env.BANK_ACCOUNT_NAME, accountNumber: env.BANK_ACCOUNT_NUMBER } : null);
/** What PayHere says about one payment. */
export type Answer = { gatewayRef: string; status: number; amount: string; currency: string; method: string | null; payload: object };
const same = (a: string, b: string) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);

/** How customers and sellers pay (PAY). */
@Injectable()
export class CheckoutService {
  private readonly log = new Logger(CheckoutService.name);
  constructor(
    private readonly orders: OrdersService, private readonly payments: PaymentRecordsService, private readonly refunds: RefundsService, private readonly payhere: PayHereService, private readonly subscriptions: SubscriptionService,
    private readonly sellers: ApplicationsService, private readonly users: UsersService, private readonly notifications: NotificationsService, private readonly tx: TransactionService,
  ) {}

  methods() { return { card: this.payhere.canPay, lankaqr: this.payhere.canPay, bank: !!bankAccount() }; }

  /** Starts a payment, or tries again, also with another method (PAY-01, PAY-04). */
  async payOrder(userId: string, number: string, dto: PayOrderDto) {
    if (!this.methods()[dto.method]) throw new ServiceUnavailableException({ code: 'METHOD_OFF', message: 'This payment method is not possible now.' });
    const buyer = dto.method === PayMethod.Bank ? null : await this.buyer(userId, dto);
    const { order, payment } = await this.tx.run(async () => {
      const order = await this.orders.startPaying(userId, number, dto.method);
      return { order, payment: await this.payments.start({ orderId: order.id }, userId, dto.method, order.total) };
    });
    const about = { method: dto.method, reference: payment.reference, amount: payment.amount, payBefore: order.payBefore };
    if (!buyer) return { ...about, bankAccount: bankAccount(), writeOnTransfer: order.number };
    const pages = dto.language && dto.language !== 'en' ? `/${dto.language}` : '';
    return { ...about, form: this.form(payment, `ApePola order ${order.number}`, buyer, `${pages}/order-success/${order.number}`, `${pages}/account/orders/${order.number}`) };
  }
  /** Only shows the account again. It never changes the order, unlike `payOrder`. */
  async bankTransfer(userId: string, number: string) {
    const order = await this.orders.one(userId, number);
    const account = bankAccount();
    if (!account) throw new ServiceUnavailableException({ code: 'METHOD_OFF', message: 'This payment method is not possible now.' });
    return { amount: order.total, bankAccount: account, writeOnTransfer: order.number };
  }
  async ofOrder(userId: string, number: string) { return this.payments.ofOrder((await this.orders.one(userId, number)).id); }

  /** One month of the Business plan (SUB-04). Paying earlier adds a month at the end. */
  async payPlan(userId: string, dto: PayerDto) {
    const businessId = await this.sellers.approvedBusinessId(userId);
    if (!this.payhere.canPay) throw new ServiceUnavailableException({ code: 'METHOD_OFF', message: 'This payment method is not possible now.' });
    const buyer = await this.buyer(userId, dto);
    const payment = await this.tx.run(async () => {
      await this.tx.lock(`plan:${businessId}`);
      return this.payments.start({ businessId }, userId, PayMethod.Card, await this.subscriptions.businessPrice());
    });
    return { method: payment.method, reference: payment.reference, amount: payment.amount, form: this.form(payment, 'ApePola Business plan, 1 month', buyer, '/seller/subscription', '/seller/subscription') };
  }

  /** PayHere's message (PAY-02). The caller already checked the signature. */
  async fromGateway(reference: string, a: Answer) {
    const found = await this.payments.byReference(reference);
    if (!found) { this.log.error(`PayHere told us about ${reference}, which we do not know`); return; }
    await this.tx.run(async () => {
      const p = (await this.payments.locked(found.id))!;
      if (!(await this.payments.addMessage(p.id, `${a.gatewayRef}:${a.status}`, a.payload))) return; // the same message again (PAY-03)
      if (a.status === 2) return this.success(p, a);
      if (a.status === -3 && p.gatewayRef === a.gatewayRef) {
        await this.payments.update(p.id, { status: S.ChargedBack });
        return this.alert(A.ChargedBack, p);
      }
      if (a.status < 0 && p.status === S.Waiting) {
        await this.payments.update(p.id, { status: S.Failed });
        const number = p.orderId && (await this.orders.numberOf(p.orderId));
        // -1 means that the customer went back by themself, so there is nothing to tell.
        if (a.status === -2 && number) await this.notifications.notify(p.userId, E.PaymentFailed, { number });
      }
    });
  }

  private async success(p: Payment, a: Answer) {
    const at = new Date();
    if (p.status !== S.Waiting && p.status !== S.Failed) {
      if (p.gatewayRef === a.gatewayRef) return;
      if (a.currency !== 'LKR') return this.alert(A.Amount, p);
      const extra = await this.payments.addExtra(p, Number(a.amount).toFixed(2), a.gatewayRef, a.method, at);
      await this.refunds.open(extra, extra.amount, A.Twice);
      return this.alert(A.Twice, extra);
    }
    if (a.currency !== 'LKR' || !same(a.amount, p.amount)) {
      await this.payments.update(p.id, { status: S.Mismatch, gatewayRef: a.gatewayRef, gatewayMethod: a.method });
      return this.alert(A.Amount, p);
    }
    await this.finish(p, { gatewayRef: a.gatewayRef, gatewayMethod: a.method }, at);
  }

  /** The money is really here. For PayHere and for approved bank slips. */
  async finish(p: Payment, change: Partial<Payment>, at: Date) {
    const paid = { ...change, status: S.Paid, paidAt: at };
    if (!p.orderId) {
      await this.payments.update(p.id, paid);
      const { until, name } = await this.subscriptions.addMonth(p.businessId!, p.id, p.amount);
      await this.notifications.notify(p.userId, E.PlanPaid, { plan: name, until });
      return;
    }
    const result = await this.orders.markPaid(p.orderId, at);
    await this.payments.update(p.id, { ...paid, isExtra: result !== 'paid' });
    if (result === 'paid') return;
    // The order was cancelled before, or already paid in another way. Finance gives it back (PAY-05).
    const why = result === 'late' ? A.Late : A.Twice;
    await this.refunds.open(p, p.amount, why);
    await this.alert(why, p);
  }

  /** Every minute, for a few payments: a message that never arrived, and the real fee (SET-08). PayHere does not promise to send a message again. */
  async askGateway() {
    if (!this.payhere.canAsk) return;
    for (const id of await this.payments.toAsk()) {
      const p = (await this.payments.byId(id))!;
      try {
        const found = await this.payhere.find(p.reference);
        await this.payments.update(id, { checkedAt: new Date() });
        for (const f of found.filter((x) => x.status === 'RECEIVED')) await this.fromGateway(p.reference, { gatewayRef: f.gatewayRef, status: 2, amount: f.amount, currency: f.currency, method: f.method, payload: { asked: true, ...f } });
        await this.tx.run(async () => {
          const now = (await this.payments.locked(id))!;
          const fee = found.find((f) => f.gatewayRef === now.gatewayRef)?.fee;
          if (now.status === S.Paid && now.gatewayFee === null && fee != null && Number(fee) >= 0 && Number(fee) <= Number(now.amount)) await this.payments.update(id, { gatewayFee: Number(fee).toFixed(2) });
        });
      } catch (e) {
        this.log.warn(`Could not ask PayHere about ${p.reference}: ${(e as Error).message}`);
        await this.payments.update(id, { checkedAt: new Date() });
      }
    }
  }

  private form(p: Payment, title: string, buyer: Buyer, back: string, cancel: string) {
    return this.payhere.checkout({ reference: p.reference, amount: p.amount, title, buyer, returnUrl: env.WEB_URL + back, cancelUrl: env.WEB_URL + cancel, qr: p.method === PayMethod.LankaQr });
  }
  private async buyer(userId: string, dto: PayerDto): Promise<Buyer> {
    const u = (await this.users.find(userId))!;
    const [email, phone] = [dto.email ?? u.email, dto.phone ?? u.phone];
    if (!email || !phone) throw new BadRequestException({ code: email ? 'PHONE_NEEDED' : 'EMAIL_NEEDED', message: `The payment company needs your ${email ? 'mobile number' : 'email'}.` });
    // The delivery address is not sent. For a gift it belongs to someone else (CHK-10).
    return { name: u.name, email, phone: `+${phone}`, address: 'Sri Lanka', city: 'Sri Lanka' };
  }
  private async alert(kind: A, p: Payment) {
    this.log.warn(`Payment ${p.reference}: ${kind}`);
    await this.notifications.notifyStaff('finance', E.FinanceAlert, { reference: p.reference, amount: p.amount, kind });
  }
}
