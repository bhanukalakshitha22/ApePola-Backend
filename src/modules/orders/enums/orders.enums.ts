export enum SuborderStatus {
  AwaitingPayment = 'awaiting_payment', Placed = 'placed', Preparing = 'preparing', ReadyForPickup = 'ready_for_pickup', OutForDelivery = 'out_for_delivery',
  DeliveryFailed = 'delivery_failed', Delivered = 'delivered', Completed = 'completed', Cancelled = 'cancelled',
}
export enum PaymentMethod { Card = 'card', LankaQr = 'lankaqr', Bank = 'bank' }
export enum ProofType { Code = 'code', Photo = 'photo', Name = 'name' }
/** Reasons given by the system. The website and the messages show them in three languages. */
export enum AutoReason { NotPaid = 'NOT_PAID', NoAnswer = 'NO_ANSWER', ByCustomer = 'BY_CUSTOMER' }
