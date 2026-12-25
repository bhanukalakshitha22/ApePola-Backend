import type { ConversationFilterDto } from '../dtos/chat.dto.js';

export type ConversationRow = { id: string; unread: number; lastKind: string | null; lastText: string | null; lastFromMe: boolean | null; total: number };

/** Reads the names in "businesses", because a search must filter and sort in one query. It never changes them. */
export function conversationList(me: string, f: ConversationFilterDto) {
  const params: unknown[] = [me];
  const $ = (v: unknown) => `$${params.push(v)}`;
  const where = [f.as === 'buyer' ? 'c.buyer_id = $1' : f.as === 'supplier' ? 'c.supplier_id = $1' : '(c.buyer_id = $1 OR c.supplier_id = $1)'];
  if (f.status) where.push(`c.status = ${$(f.status)}`);
  if (f.unread !== undefined) where.push(f.unread ? 'u.n > 0' : 'u.n = 0');
  if (f.q) { const w = $(`%${f.q.replace(/[\\%_]/g, '\\$&')}%`); where.push(`(o.name ILIKE ${w} OR c.subject ILIKE ${w} OR EXISTS (SELECT 1 FROM messages x WHERE x.conversation_id = c.id AND x.text ILIKE ${w}))`); }
  return {
    params,
    sql: `SELECT c.id, u.n AS unread, l.kind AS "lastKind", left(l.text, 200) AS "lastText", l.sender_business_id = $1 AS "lastFromMe", count(*) OVER ()::int AS total
      FROM conversations c JOIN businesses o ON o.id = CASE WHEN c.buyer_id = $1 THEN c.supplier_id ELSE c.buyer_id END
      CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM messages m WHERE m.conversation_id = c.id AND m.sender_business_id <> $1 AND m.seq > CASE WHEN c.buyer_id = $1 THEN c.buyer_read_seq ELSE c.supplier_read_seq END) u
      LEFT JOIN LATERAL (SELECT kind, text, sender_business_id FROM messages m WHERE m.conversation_id = c.id ORDER BY seq DESC LIMIT 1) l ON true
      WHERE ${where.join(' AND ')} ORDER BY c.last_message_at DESC, c.id LIMIT ${Number(f.size)} OFFSET ${(f.page - 1) * f.size}`,
  };
}
