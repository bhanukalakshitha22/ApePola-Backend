import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { TicketPriority, TicketStatus, TicketType } from '../enums/support.enums.js';

@Entity('support_tickets')
export class SupportTicket {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column({ type: 'text', insert: false }) number: string;
  @Column('uuid') userId: string;
  @Column('uuid', { nullable: true }) suborderId: string | null;
  /** Written by the shop of this parcel, not by its customer. */
  @Column('boolean') asSeller: boolean;
  @Column('text') type: TicketType;
  @Column('text') subject: string;
  @Column('text', { default: 'normal' }) priority: TicketPriority;
  @Column('text', { default: 'open' }) status: TicketStatus;
  @Column('uuid', { nullable: true }) assignedTo: string | null;
  @Column('timestamptz', { default: () => 'now()' }) lastMessageAt: Date;
  @Column('timestamptz', { nullable: true }) resolvedAt: Date | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('ticket_messages')
export class TicketMessage {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') ticketId: string;
  @Column('uuid') userId: string;
  @Column('boolean') byStaff: boolean;
  @Column('text') text: string;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
@Entity('ticket_files')
export class TicketFile {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') messageId: string;
  @Column('text') fileKey: string;
  @Column('text') name: string;
}
