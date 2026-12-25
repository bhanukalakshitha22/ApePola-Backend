import { type CanActivate, type ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES } from '../../../common/decorators/index.js';

/** Checks @RequireRoles on the server for every request (AUTH-06). */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const needed = this.reflector.getAllAndOverride<string[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (!needed?.length) return true;
    const mine: string[] = ctx.switchToHttp().getRequest().user?.roles ?? [];
    if (needed.some((r) => mine.includes(r))) return true;
    throw new ForbiddenException({ code: 'ROLE_NEEDED', message: 'You do not have permission to do this.' });
  }
}
