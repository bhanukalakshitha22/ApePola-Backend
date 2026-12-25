import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthUser } from '../../../common/auth-user.js';
import { RolesService } from '../../roles/services/roles.service.js';
import { UsersService } from '../../users/services/users.service.js';
import type { Session } from '../models/session.model.js';
import { SessionsRepository } from '../repository/sessions.repository.js';

export const SESSION_DAYS = 30;
const GRACE_MS = 30_000;
export type Tokens = { accessToken: string; refreshToken?: string };
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const expiry = () => new Date(Date.now() + SESSION_DAYS * 86_400_000);

/** A short access token (15 minutes) and a refresh token that changes at every use. */
@Injectable()
export class SessionsService {
  constructor(private readonly sessions: SessionsRepository, private readonly jwt: JwtService, private readonly users: UsersService, private readonly roles: RolesService) {}

  async start(userId: string): Promise<Tokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    const id = await this.sessions.create({ userId, tokenHash: hash(refreshToken), rotatedAt: new Date(), expiresAt: expiry() });
    return { accessToken: await this.sign(userId, id), refreshToken };
  }

  async renew(token: string | undefined): Promise<Tokens> {
    if (!token) throw this.expired();
    const old = hash(token);
    const s = await this.sessions.byToken(old);
    if (s) {
      await this.checkUser(s);
      const refreshToken = randomBytes(32).toString('base64url');
      if (await this.sessions.rotate(s.id, old, hash(refreshToken), expiry())) return { accessToken: await this.sign(s.userId, s.id), refreshToken };
    }
    const previous = await this.sessions.byPreviousToken(old);
    if (!previous) throw this.expired();
    // Two browser tabs can renew at the same moment. Later than that, the token was probably stolen, so this login ends.
    if (Date.now() - previous.rotatedAt.getTime() > GRACE_MS) {
      await this.sessions.remove(previous.id);
      throw this.expired();
    }
    await this.checkUser(previous);
    return { accessToken: await this.sign(previous.userId, previous.id) };
  }

  /** Checked in the database at every request, so a suspension, logout or role change works at once. */
  async authenticate(accessToken: string): Promise<AuthUser> {
    const p = await this.jwt.verifyAsync<{ sub: string; sid: string }>(accessToken).catch(() => { throw this.expired(); });
    const [session, user, roles] = await Promise.all([this.sessions.active(p.sid), this.users.find(p.sub), this.roles.of(p.sub)]);
    if (!session || session.userId !== p.sub || !user || user.suspendedAt || !user.verifiedAt) throw this.expired();
    return { id: user.id, sessionId: session.id, roles };
  }

  async end(token: string | undefined) {
    const s = token && (await this.sessions.byToken(hash(token)));
    if (s) await this.sessions.remove(s.id);
  }
  async endAll(userId: string, except?: string) { await this.sessions.removeAll(userId, except); }

  private async checkUser(s: Session) {
    const u = await this.users.find(s.userId);
    if (!u || u.suspendedAt) throw this.expired();
  }
  private sign(sub: string, sid: string) { return this.jwt.signAsync({ sub, sid }); }
  private expired() { return new UnauthorizedException({ code: 'LOGIN_NEEDED', message: 'Please log in.' }); }
}
