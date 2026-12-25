/** Saved in the database. */
export enum RequestStatus {
  WaitingSeller = 'waiting_seller', Question = 'question', AwaitingCustomer = 'awaiting_customer', WaitingPayment = 'waiting_payment', Rejected = 'rejected', OfferRejected = 'offer_rejected', Cancelled = 'cancelled',
}
/** What people see (CUS-09). These two follow from the end date of the offer and from the payment. */
export enum ShownStatus { OfferExpired = 'offer_expired', OrderCreated = 'order_created' }
export enum OfferStatus { Open = 'open', Replaced = 'replaced', Rejected = 'rejected', Accepted = 'accepted' }
