import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

/** Every error has the same shape: { code, message }. Details of unexpected errors stay in the log. */
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  private readonly log = new Logger('Errors');
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request>();
    if (error instanceof HttpException) {
      const r = error.getResponse();
      const body = typeof r === 'string' ? { message: r } : (r as Record<string, unknown>);
      const { statusCode: _s, error: _e, ...rest } = body;
      const code = rest.code ?? (Array.isArray(rest.message) ? 'INVALID_INPUT' : 'ERROR_' + error.getStatus());
      if (rest.retryAfter) res.setHeader('Retry-After', String(rest.retryAfter));
      return res.status(error.getStatus()).json({ ...rest, code });
    }
    const pg = (error as { driverError?: { code?: string } }).driverError?.code;
    if (pg === '23505') return res.status(409).json({ code: 'ALREADY_EXISTS', message: 'This already exists.' });
    this.log.error(`${req.method} ${req.path}`, error instanceof Error ? error.stack : String(error));
    return res.status(500).json({ code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.' });
  }
}
