import { Controller, Get, Query } from '@nestjs/common';
import { RequireRoles } from '../../../common/decorators/index.js';
import { AuditFilterDto } from '../dtos/audit-filter.dto.js';
import { AuditLogsService } from '../services/audit-logs.service.js';

@RequireRoles('admin')
@Controller('admin/audit-logs')
export class AuditLogsController {
  constructor(private readonly logs: AuditLogsService) {}
  @Get() list(@Query() filter: AuditFilterDto) { return this.logs.list(filter); }
}
