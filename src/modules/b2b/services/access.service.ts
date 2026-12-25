import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { StorageService } from '../../../services/storage/storage.service.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import type { BusinessCard } from '../pipelines/directory.pipeline.js';
import { B2bRepository } from '../repository/b2b.repository.js';

/** Why no new message can be sent. `NOT_AVAILABLE` never says if the other side has no plan or blocked you. */
export type Stop = 'YOUR_PLAN' | 'YOU_BLOCKED' | 'NOT_AVAILABLE';
const words: Record<Stop, string> = { YOUR_PLAN: 'You need an active Business plan for this.', YOU_BLOCKED: 'You blocked this business.', NOT_AVAILABLE: 'This business cannot get new messages now.' };

/** Who may use wholesale, and with whom (B2B-01, B2B-02, B2B-09). */
@Injectable()
export class AccessService {
  constructor(private readonly b2b: B2bRepository, private readonly sellers: ApplicationsService, private readonly storage: StorageService) {}

  /** The business of this person. Old messages and orders stay readable without a plan (B2B-03). */
  mine(userId: string) { return this.sellers.approvedBusinessId(userId); }
  async mineActive(userId: string) {
    const id = await this.mine(userId);
    if (!(await this.isActive(id))) throw this.stopped('YOUR_PLAN');
    return id;
  }
  async isActive(id: string) { return (await this.b2b.active([id])).has(id); }
  ownerOf(businessId: string) { return this.sellers.ownerOf(businessId); }

  async stop(me: string, other: string): Promise<Stop | null> {
    const active = await this.b2b.active([me, other]);
    if (!active.has(me)) return 'YOUR_PLAN';
    const blocks = await this.b2b.blocks(me, other);
    if (blocks.some((b) => b.blockerId === me)) return 'YOU_BLOCKED';
    return !active.has(other) || blocks.length ? 'NOT_AVAILABLE' : null;
  }
  async mustReach(me: string, other: string) { const s = await this.stop(me, other); if (s) throw this.stopped(s); }
  stopped(s: Stop) { return new ForbiddenException({ code: s, message: words[s] }); }

  /** Small cards for lists, also of businesses without a plan. */
  async cards(ids: string[]) { return new Map((await this.b2b.cards([...new Set(ids)])).map((c) => [c.id, this.card(c)])); }
  card({ logoKey, total: _t, ...c }: BusinessCard) { return { ...c, logoUrl: this.storage.publicUrl(logoKey) }; }

  // ---- blocks ----
  async blocked(userId: string) {
    const rows = await this.b2b.blockedBy(await this.mine(userId));
    const cards = await this.cards(rows.map((r) => r.blockedId));
    return rows.map((r) => ({ business: cards.get(r.blockedId)!, since: r.createdAt }));
  }
  async block(userId: string, other: string) {
    const me = await this.mine(userId);
    if (me === other || !(await this.cards([other])).size) throw this.missing();
    await this.b2b.block(me, other);
  }
  async unblock(userId: string, other: string) { await this.b2b.unblock(await this.mine(userId), other); }
  missing() { return new NotFoundException({ code: 'BUSINESS_NOT_FOUND', message: 'This business is not in the wholesale directory.' }); }
}
