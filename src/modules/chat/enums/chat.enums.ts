export enum ConversationStatus { NewInquiry = 'new_inquiry', Negotiating = 'negotiating', Quoted = 'quoted', Ordered = 'ordered', Closed = 'closed' }
/** `answer` is the buyer's answer to a quotation. All kinds except `text` point to something with `refId`. */
export enum MessageKind { Text = 'text', Requirement = 'requirement', Inquiry = 'inquiry', Quotation = 'quotation', Answer = 'answer', Order = 'order' }
export enum ReportStatus { Open = 'open', Handling = 'handling', Closed = 'closed' }
