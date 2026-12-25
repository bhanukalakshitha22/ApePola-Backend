import { Body, Controller, HttpCode, Ip, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public } from '../../../common/decorators/index.js';
import { isProduction } from '../../../config/env.js';
import { RateLimitService } from '../../../services/redis/rate-limit.service.js';
import { ChangePasswordDto, CodeDto, ContactCodeDto, ContactDto, LoginDto, RegisterDto, ResetPasswordDto } from '../dtos/auth.dto.js';
import { CodePurpose } from '../enums/code-purpose.enum.js';
import { AuthService } from '../services/auth.service.js';
import { SESSION_DAYS, SessionsService, type Tokens } from '../services/sessions.service.js';

const COOKIE = 'apepola_refresh';
const cookie = { httpOnly: true, secure: isProduction, sameSite: 'lax', path: '/api/auth' } as const;

/**
 * The access token goes in the header "Authorization: Bearer ...".
 * The refresh token is only in a cookie that page scripts cannot read.
 */
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionsService, private readonly limit: RateLimitService) {}

  @Public() @Post('register') @HttpCode(202)
  async register(@Body() dto: RegisterDto, @Ip() ip: string) {
    await this.limit.hit(`register:${ip}`, 20, 3600);
    await this.auth.register(dto);
    return { message: 'We sent you a code.' };
  }
  @Public() @Post('verify') @HttpCode(200)
  async verify(@Body() dto: ContactCodeDto, @Ip() ip: string, @Res({ passthrough: true }) res: Response) {
    await this.limit.hit(`verify:${ip}`, 50, 3600);
    return this.reply(res, await this.auth.verify(dto.contact, dto.code));
  }
  @Public() @Post('send-code') @HttpCode(202)
  async sendCode(@Body() dto: ContactDto, @Ip() ip: string) {
    await this.limit.hit(`send:${ip}`, 20, 3600);
    await this.auth.sendAgain(dto.contact, CodePurpose.VerifyAccount);
    return { message: 'If this account is waiting for a code, we sent one.' };
  }
  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: LoginDto, @Ip() ip: string, @Res({ passthrough: true }) res: Response) {
    return this.reply(res, await this.auth.login(dto.contact, dto.password, ip));
  }
  @Public() @Post('refresh') @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.reply(res, await this.sessions.renew(req.cookies?.[COOKIE]));
  }
  @Public() @Post('logout') @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.sessions.end(req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, cookie);
  }
  @Public() @Post('forgot-password') @HttpCode(202)
  async forgot(@Body() dto: ContactDto, @Ip() ip: string) {
    await this.limit.hit(`send:${ip}`, 20, 3600);
    await this.auth.sendAgain(dto.contact, CodePurpose.ResetPassword);
    return { message: 'If this account exists, we sent a code.' };
  }
  @Public() @Post('reset-password') @HttpCode(204)
  async reset(@Body() dto: ResetPasswordDto, @Ip() ip: string) {
    await this.limit.hit(`verify:${ip}`, 50, 3600);
    await this.auth.resetPassword(dto.contact, dto.code, dto.password);
  }
  @Post('change-password') @HttpCode(204)
  changePassword(@CurrentUser() me: AuthUser, @Body() dto: ChangePasswordDto) { return this.auth.changePassword(me.id, me.sessionId, dto.current, dto.password); }
  @Post('change-contact') @HttpCode(202)
  async askContact(@CurrentUser() me: AuthUser, @Body() dto: ContactDto) { await this.auth.askContactChange(me.id, dto.contact); return { message: 'We sent a code to the new email or number.' }; }
  @Post('change-contact/confirm') @HttpCode(200)
  confirmContact(@CurrentUser() me: AuthUser, @Body() dto: CodeDto) { return this.auth.confirmContactChange(me.id, dto.code); }

  private reply(res: Response, t: Tokens) {
    if (t.refreshToken) res.cookie(COOKIE, t.refreshToken, { ...cookie, maxAge: SESSION_DAYS * 86_400_000 });
    return { accessToken: t.accessToken };
  }
}
