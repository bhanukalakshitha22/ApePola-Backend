export enum ReturnReason { Damaged = 'damaged', Wrong = 'wrong', Missing = 'missing', Quality = 'quality' }
/** RET-07 */
export enum ReturnStatus { Requested = 'requested', Approved = 'approved', Refused = 'refused', ItemReceived = 'item_received', Refunded = 'refunded', Closed = 'closed' }
export enum ReturnOutcome { Refund = 'refund', Replace = 'replace', Refused = 'refused', Withdrawn = 'withdrawn' }
/** Who caused it (D5). ApePola pays only when it was the courier (RET-08). */
export enum Fault { Seller = 'seller', Courier = 'courier', Customer = 'customer' }
export enum ReturnAnswer { Refund = 'refund', Replace = 'replace', Refuse = 'refuse' }
export enum ClaimStatus { Open = 'open', Received = 'received', GivenUp = 'given_up' }
