export enum ReturnReason { Damaged = 'damaged', Wrong = 'wrong', Missing = 'missing', Quality = 'quality' }
/** RET-07 */
export enum ReturnStatus { Requested = 'requested', Approved = 'approved', Refused = 'refused', ItemReceived = 'item_received', Refunded = 'refunded', Closed = 'closed' }
export enum ReturnOutcome { Refund = 'refund', Replace = 'replace', Refused = 'refused', Withdrawn = 'withdrawn' }
/** Who caused it (D5). ApePola pays only when it was the courier (RET-08). */
export enum Fault { Seller = 'seller', Courier = 'courier', Customer = 'customer' }
/** Who must do the next step. */
export enum WaitingFor { Seller = 'seller', Customer = 'customer', Support = 'support', Nobody = 'nobody' }
export enum ReturnAnswer { Refund = 'refund', Replace = 'replace', Refuse = 'refuse' }
export enum ClaimStatus { Open = 'open', Received = 'received', GivenUp = 'given_up' }
