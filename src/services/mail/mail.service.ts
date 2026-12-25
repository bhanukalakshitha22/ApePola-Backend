import { Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { env, isProduction } from '../../config/env.js';

/** Office 365 email. Only this file changes if you move to another email service. */
@Injectable()
export class MailService {
  private readonly transport = createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    requireTLS: isProduction && env.SMTP_PORT !== 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
  async send(to: string, subject: string, text: string) {
    await this.transport.sendMail({ from: env.SMTP_FROM, to, subject, text });
  }
}
