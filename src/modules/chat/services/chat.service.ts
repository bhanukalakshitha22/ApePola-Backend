import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { fileName, type SentFile } from '../../../common/files.js';
import { paged } from '../../../common/dtos/page.dto.js';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { StorageService } from '../../../services/storage/storage.service.js';
import { AccessService } from '../../b2b/services/access.service.js';
import { NotificationEvent as E } from '../../notifications/enums/notification-event.enum.js';
import { NotificationsService } from '../../notifications/services/notifications.service.js';
import { CatalogService } from '../../products/services/catalog.service.js';
import { ChatGateway } from '../controllers/chat.gateway.js';
import type { ConversationFilterDto, MessagePageDto, SendMessageDto, StartChatDto } from '../dtos/chat.dto.js';
import { ConversationStatus as S, MessageKind } from '../enums/chat.enums.js';
import type { Conversation, Message, MessageFile } from '../models/chat.models.js';
import { ChatRepository } from '../repository/chat.repository.js';

export type Seat = { conversation: Conversation; me: string; other: string; side: 'buyer' | 'supplier' };
type Extra = { text?: string | null; productId?: string | null; refId?: string; files?: Partial<MessageFile>[]; status?: S; event?: { name: E; data: Record<string, string> } };

/** Private chat between two businesses (B2B-06 to B2B-08). */
@Injectable()
export class ChatService {
  constructor(
    private readonly chats: ChatRepository, private readonly access: AccessService, private readonly catalog: CatalogService, private readonly gateway: ChatGateway,
    private readonly notifications: NotificationsService, private readonly storage: StorageService, private readonly limits: RateLimitService, private readonly tx: TransactionService,
  ) {}

  // ---- for the other wholesale modules ----
  /** The conversation of these two, new or old. Call it inside a transaction. */
  async open(buyerId: string, supplierId: string, subject: string, requirementId?: string) {
    await this.tx.lock(`chat:${buyerId}:${supplierId}`);
    const old = await this.chats.between(buyerId, supplierId);
    if (!old) return this.chats.add({ buyerId, supplierId, subject, requirementId: requirementId ?? null, status: S.Negotiating });
    if (requirementId) await this.chats.update(old.id, { requirementId, subject });
    return old;
  }
  /** Only the two businesses get in. Everyone else sees "not found" (B2B-08). */
  async seat(userId: string, id: string): Promise<Seat> {
    const me = await this.access.mine(userId);
    const conversation = await this.chats.one(id);
    if (!conversation || ![conversation.buyerId, conversation.supplierId].includes(me)) throw this.missing();
    const side = conversation.buyerId === me ? 'buyer' : 'supplier';
    return { conversation, me, side, other: side === 'buyer' ? conversation.supplierId : conversation.buyerId };
  }
  /** Do this first when you change something in a conversation, so two changes wait for each other. */
  async lock(id: string) { return (await this.chats.locked(id))!; }

  /** Every message goes through here. Checks both sides, counts, tells the other side (B2B-02, B2B-07). */
  post(userId: string, me: string, id: string, kind: MessageKind, x: Extra) {
    return this.tx.run(async () => {
      const c = await this.lock(id);
      const other = c.buyerId === me ? c.supplierId : c.buyerId;
      await this.access.mustReach(me, other);
      const first = !(await this.chats.hasUnread(id, me, c.buyerId === other ? c.buyerReadSeq : c.supplierReadSeq));
      const m = await this.chats.addMessage({ conversationId: id, senderBusinessId: me, senderUserId: userId, kind, text: x.text || null, productId: x.productId ?? null, refId: x.refId ?? null }, x.files ?? []);
      await this.chats.read(id, c.buyerId === me ? 'buyer' : 'supplier', Number(m.seq));
      const status = x.status ?? (c.status === S.Closed || (c.status === S.NewInquiry && c.supplierId === me) ? S.Negotiating : c.status);
      if (status !== c.status) await this.chats.update(id, { status });
      // One email for new messages, not one for each line. The next comes after they were read.
      const from = (await this.access.cards([me])).get(me)!.name;
      if (x.event) await this.notifications.notify(await this.access.ownerOf(other), x.event.name, { from, ...x.event.data });
      else if (first) await this.notifications.notify(await this.access.ownerOf(other), E.BusinessMessage, { from });
      await this.tell([me, other], 'message', { conversationId: id, seq: Number(m.seq) });
      return m;
    });
  }
  tell(businessIds: string[], event: 'message' | 'read' | 'order', data: Record<string, unknown>) { return this.tx.afterCommit(async () => this.gateway.tell(businessIds, event, data)); }

  // ---- for the businesses ----
  async start(userId: string, d: StartChatDto) {
    const me = await this.access.mineActive(userId);
    if (me === d.businessId) throw new BadRequestException({ code: 'OWN_BUSINESS', message: 'You cannot write to yourself.' });
    await this.slowDown(me);
    const id = await this.tx.run(async () => {
      await this.access.mustReach(me, d.businessId);
      const c = await (d.as === 'buyer' ? this.open(me, d.businessId, d.text.slice(0, 80)) : this.open(d.businessId, me, d.text.slice(0, 80)));
      await this.post(userId, me, c.id, MessageKind.Text, { text: d.text });
      return c.id;
    });
    return this.one(userId, id);
  }
  async send(userId: string, id: string, d: SendMessageDto, files: SentFile[] = []) {
    const { me, other } = await this.seat(userId, id);
    await this.access.mustReach(me, other); // before anything is uploaded
    await this.slowDown(me);
    if (!d.text && !d.productId && !files.length) throw new BadRequestException({ code: 'MESSAGE_EMPTY', message: 'Write something, or choose a file or a product.' });
    if (d.productId) {
      const [p] = await this.catalog.facts([d.productId]);
      if (!p?.isLive || p.businessId !== me) throw new NotFoundException({ code: 'PRODUCT_NOT_FOUND', message: 'This is not one of your products on ApePola.' });
    }
    const saved: Partial<MessageFile>[] = [];
    try {
      for (const f of files) { const { key, size } = await this.storage.take('private', `chat/${id}`, f, 'document'); saved.push({ fileKey: key, name: fileName(f.name), sizeBytes: size }); }
      const m = await this.post(userId, me, id, MessageKind.Text, { text: d.text, productId: d.productId, files: saved });
      return (await this.views([m], me))[0];
    } catch (e) {
      for (const f of saved) await this.storage.remove('private', f.fileKey!);
      throw e;
    }
  }

  async list(userId: string, f: ConversationFilterDto) {
    const me = await this.access.mine(userId);
    const rows = await this.chats.list(me, f);
    const all = await this.chats.byIds(rows.map((r) => r.id));
    const cards = await this.access.cards(all.flatMap((c) => [c.buyerId, c.supplierId]));
    const items = rows.map((r) => {
      const c = all.find((x) => x.id === r.id)!;
      return { ...this.view(c, me, cards), unread: r.unread, last: r.lastKind && { kind: r.lastKind, text: r.lastText, fromMe: r.lastFromMe } };
    });
    return { ...paged(items, rows[0]?.total ?? 0, f), unread: await this.chats.unread(me) };
  }
  /** `stop` says why no new message can be sent, or null (B2B-03). */
  async one(userId: string, id: string) {
    const { conversation: c, me, other } = await this.seat(userId, id);
    return { ...this.view(c, me, await this.access.cards([other])), stop: await this.access.stop(me, other) };
  }
  async messages(userId: string, id: string, p: MessagePageDto) { const { me } = await this.seat(userId, id); return this.views(await this.chats.page(id, p), me); }
  async read(userId: string, id: string, seq: number) {
    const { me, other, side } = await this.seat(userId, id);
    await this.chats.read(id, side, seq);
    await this.tell([me, other], 'read', { conversationId: id, by: me, seq });
  }
  async close(userId: string, id: string) { await this.seat(userId, id); await this.chats.update(id, { status: S.Closed }); return this.one(userId, id); }
  async file(userId: string, id: string, fileId: string) { await this.seat(userId, id); return this.fileLink(id, fileId); }

  /** For staff who handle a report. The caller checks that. */
  async forReport(id: string, p: MessagePageDto) { return this.views(await this.chats.page(id, p), null); }
  async fileLink(id: string, fileId: string) {
    const f = await this.chats.file(id, fileId);
    if (!f) throw new NotFoundException({ code: 'FILE_NOT_FOUND', message: 'This file does not exist.' });
    return { name: f.name, ...(await this.storage.privateLink(f.fileKey)) };
  }

  private view(c: Conversation, me: string, cards: Awaited<ReturnType<AccessService['cards']>>) {
    const side = c.buyerId === me ? 'buyer' : 'supplier';
    return {
      id: c.id, as: side, with: cards.get(side === 'buyer' ? c.supplierId : c.buyerId)!, subject: c.subject, status: c.status, requirementId: c.requirementId, lastMessageAt: c.lastMessageAt,
      /** The other side has read everything up to this message. */ readByOther: Number(side === 'buyer' ? c.supplierReadSeq : c.buyerReadSeq),
    };
  }
  private async views(rows: Message[], me: string | null) {
    const files = rows.length ? await this.chats.filesOf(rows.map((m) => m.id)) : [];
    const products = await this.catalog.facts(rows.flatMap((m) => m.productId ?? []));
    return rows.map((m) => {
      const p = products.find((x) => x.id === m.productId);
      return {
        id: m.id, seq: Number(m.seq), kind: m.kind, from: m.senderBusinessId, ...(me && { fromMe: m.senderBusinessId === me }), text: m.text, refId: m.refId, at: m.createdAt,
        product: p ? { id: p.id, name: p.name, imageUrl: p.imageUrl, slug: p.isLive ? p.slug : null } : null, files: files.filter((f) => f.messageId === m.id).map((f) => ({ id: f.id, name: f.name, size: f.sizeBytes })),
      };
    });
  }
  private slowDown(businessId: string) { return this.limits.hit(`chat:${businessId}`, 60, 60); }
  private missing() { return new NotFoundException({ code: 'CONVERSATION_NOT_FOUND', message: 'This conversation does not exist.' }); }
}
