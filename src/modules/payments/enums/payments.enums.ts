export enum PayMethod { Card = 'card', LankaQr = 'lankaqr', Bank = 'bank' }
export enum PaymentStatus { Waiting = 'waiting', Checking = 'checking', Paid = 'paid', Failed = 'failed', /** The amount is not right. */ Mismatch = 'mismatch', ChargedBack = 'charged_back' }
export enum RefundStatus { /** The buyer must give a bank account first. */ AccountNeeded = 'account_needed', Requested = 'requested', Processing = 'processing', Paid = 'paid', Failed = 'failed' }
export enum SlipStatus { Waiting = 'waiting', Approved = 'approved', Rejected = 'rejected' }
/** Why finance must look at something. */
export enum FinanceAlert { Late = 'LATE', Twice = 'TWICE', Amount = 'AMOUNT', ChargedBack = 'CHARGED_BACK' }
