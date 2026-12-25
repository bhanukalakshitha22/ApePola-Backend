export enum TicketType { Payment = 'payment', Delivery = 'delivery', Return = 'return', Product = 'product', Account = 'account', Other = 'other' }
/** While one of these is open about a parcel, the seller's money waits (SUP-03). */
export const DISPUTES = [TicketType.Payment, TicketType.Delivery, TicketType.Return];
export enum TicketPriority { Low = 'low', Normal = 'normal', High = 'high' }
export enum TicketStatus { Open = 'open', InProgress = 'in_progress', Escalated = 'escalated', Resolved = 'resolved' }
