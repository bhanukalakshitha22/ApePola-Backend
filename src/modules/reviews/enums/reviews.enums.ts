/** Customer and business reviews are never mixed (REV-08). */
export enum ReviewKind { Customer = 'customer', Business = 'business' }
export enum ReviewState { Visible = 'visible', Reported = 'reported', Hidden = 'hidden' }
export enum ShopList { ToAnswer = 'to-answer' }
export enum ReviewSort { Newest = 'newest', Highest = 'highest', Lowest = 'lowest' }
