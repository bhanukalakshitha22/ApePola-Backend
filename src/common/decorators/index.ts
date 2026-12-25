import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from '../auth-user.js';

export const PUBLIC = 'apepola:public';
/** Every route needs a login, except the ones marked with this. */
export const Public = () => SetMetadata(PUBLIC, true);
export const ROLES = 'apepola:roles';
/** One of these staff roles is needed. A role is never replaced by another one, so finance work needs "finance" even for an administrator (ADM-02). */
export const RequireRoles = (...roles: ('admin' | 'finance' | 'support')[]) => SetMetadata(ROLES, roles);
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request & { user: AuthUser }>().user);
