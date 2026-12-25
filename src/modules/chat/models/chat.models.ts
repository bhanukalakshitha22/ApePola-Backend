import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { ConversationStatus, MessageKind, ReportStatus } from '../enums/chat.enums.js';

/** One for each buyer and supplier. If they also trade the other way round, that is a second one. */
@Entity('conversations')
export class Conversation {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') buyerId: string;
  @Column('uuid') supplierId: string;
  @Column('text') subject: string;
  /** The buying requirement at the top of the chat (B2B-22). */
  @Column('uuid', { nullable: true }) requirementId: string | null;
  @Column('text') status: ConversationStatus;
  /** Everything up to this number is read. */
  @Column('bigint', { default: 0 }) buyerReadSeq: string;
  @Column('bigint', { default: 0 }) supplierReadSeq: string;
  @Column({ type: 'timestamptz', insert: false }) lastMessageAt: Date;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
}
@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid') id: string;
  /** Counts up. The order does not depend on a clock. */
  @Column({ type: 'bigint', insert: false }) seq: string;
  @Column('uuid') conversationId: string;
  @Column('uuid') senderBusinessId: string;
  @Column('uuid') senderUserId: string;
  @Column('text') kind: MessageKind;
  @Column('text', { nullable: true }) text: string | null;
  @Column('uuid', { nullable: true }) productId: string | null;
  @Column('uuid', { nullable: true }) refId: string | null;
  @Column({ type: 'timestamptz', insert: false }) createdAt: Date;
}
@Entity('message_files')
export class MessageFile {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') messageId: string;
  @Column('text') fileKey: string;
  @Column('text') name: string;
  @Column('int') sizeBytes: number;
}
@Entity('business_reports')
export class BusinessReport {
  @PrimaryGeneratedColumn('uuid') id: string;
  @Column('uuid') reporterId: string;
  @Column('uuid') reportedId: string;
  @Column('uuid', { nullable: true }) conversationId: string | null;
  @Column('text') reason: string;
  @Column('text') status: ReportStatus;
  @Column('uuid', { nullable: true }) handledBy: string | null;
  @Column('text', { nullable: true }) outcome: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt: Date;
  @Column('timestamptz', { nullable: true }) closedAt: Date | null;
}
