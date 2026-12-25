import { Controller, Get, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { PeriodDto } from '../dtos/reports.dto.js';
import { ReportsService } from '../services/reports.service.js';

const send = (res: Response, f: { name: string; text: string }) => { res.type('text/csv; charset=utf-8').attachment(f.name).send(f.text); };

@Controller('seller')
export class SellerReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get('report') report(@CurrentUser() me: AuthUser, @Query() d: PeriodDto) { return this.reports.seller(me.id, d); }
  @Get('statement.csv') async statement(@CurrentUser() me: AuthUser, @Query() d: PeriodDto, @Res() res: Response) { send(res, await this.reports.statementCsv(me.id, d)); }
}
@RequireRoles('admin', 'finance')
@Controller('admin/reports')
export class AdminReportsController {
  constructor(private readonly reports: ReportsService) {}
  @Get() report(@Query() d: PeriodDto) { return this.reports.admin(d); }
  @Get('commissions.csv') async commissions(@CurrentUser() me: AuthUser, @Query() d: PeriodDto, @Res() res: Response) { send(res, await this.reports.commissionsCsv(me.id, d)); }
}
