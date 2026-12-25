export enum ProductStatus { Draft = 'draft', Waiting = 'waiting', Live = 'live', Hidden = 'hidden', Rejected = 'rejected' }
export enum ChangeStatus { Waiting = 'waiting', Approved = 'approved', Rejected = 'rejected', Withdrawn = 'withdrawn', Replaced = 'replaced' }
/** When a product can be ready (PRD-14). The same names as on the website. */
export enum AvailabilityType { InStock = 'in-stock', Weekly = 'weekly', MadeToOrder = 'made-to-order', Notice = 'notice', Season = 'season', PreOrder = 'pre-order' }
