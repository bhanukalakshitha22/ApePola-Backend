import { Injectable } from '@nestjs/common';
import { In, LessThan, MoreThan } from 'typeorm';
import { BaseRepository } from '../../../services/database/base.repository.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import type { ConversationFilterDto, MessagePageDto } from '../dtos/chat.dto.js';
import { Conversation, Message, MessageFile } from '../models/chat.models.js';
import { conversationList, type ConversationRow } from '../pipelines/conversation-list.pipeline.js';

@Injectable()
export class ChatRepository extends BaseRepository<Conversation> {
  constructor(tx: TransactionService) { super(tx, Conversation); }
  private get messages() { return this.tx.manager.getRepository(Message); }
  private get files() { return this.tx.manager.getRepository(MessageFile); }

  one(id: string) { return this.repo.findOneBy({ id }); }
  byIds(ids: string[]) { return this.repo.findBy({ id: In(ids) }); }
  between(buyerId: string, supplierId: string) { return this.repo.findOneBy({ buyerId, supplierId }); }
  /** Messages of one conversation are saved one after the other. */
  locked(id: string) { return this.repo.findOne({ where: { id }, lock: { mode: 'pessimistic_write' } }); }
  add(c: Partial<Conversation>) { return this.repo.save(c); }
  update(id: string, change: Partial<Conversation>) { return this.repo.update({ id }, change); }
  list(me: string, f: ConversationFilterDto) { const { sql, params } = conversationList(me, f); return this.query<ConversationRow>(sql, params); }

  async addMessage(m: Partial<Message>, files: Partial<MessageFile>[]) {
    const { identifiers } = await this.messages.insert(m);
    const id = identifiers[0].id as string;
    if (files.length) await this.files.insert(files.map((f) => ({ ...f, messageId: id })));
    await this.query('UPDATE conversations SET last_message_at = clock_timestamp() WHERE id = $1', [m.conversationId]);
    return (await this.messages.findOneBy({ id }))!;
  }
  /** Has the other side already something to read from this sender? */
  hasUnread(conversationId: string, senderBusinessId: string, readSeq: string) { return this.messages.existsBy({ conversationId, senderBusinessId, seq: MoreThan(readSeq) }); }
  page(conversationId: string, p: MessagePageDto) {
    // After "after" the oldest come first, so nothing is left out when there are many.
    const seq = p.after != null ? MoreThan(String(p.after)) : p.before ? LessThan(String(p.before)) : undefined;
    return this.messages.find({ where: { conversationId, ...(seq && { seq }) }, order: { seq: p.after != null ? 'ASC' : 'DESC' }, take: p.size });
  }
  filesOf(messageIds: string[]) { return this.files.findBy({ messageId: In(messageIds) }); }
  async file(conversationId: string, id: string) {
    const f = await this.files.findOneBy({ id });
    return f && (await this.messages.existsBy({ id: f.messageId, conversationId })) ? f : null;
  }
  read(id: string, side: 'buyer' | 'supplier', seq: number) {
    return this.query(`UPDATE conversations SET ${side}_read_seq = greatest(${side}_read_seq, least($2, (SELECT coalesce(max(seq), 0) FROM messages WHERE conversation_id = $1))) WHERE id = $1`, [id, seq]);
  }
  async unread(me: string) {
    return (await this.query<{ n: number }>(`SELECT count(DISTINCT c.id)::int AS n FROM conversations c JOIN messages m ON m.conversation_id = c.id AND m.sender_business_id <> $1
      AND m.seq > CASE WHEN c.buyer_id = $1 THEN c.buyer_read_seq ELSE c.supplier_read_seq END WHERE c.buyer_id = $1 OR c.supplier_id = $1`, [me]))[0].n;
  }
}
