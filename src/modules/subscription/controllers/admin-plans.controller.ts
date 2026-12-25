import { Body, Controller, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { PlanPriceDto } from '../dtos/subscription.dto.js';
import { SubscriptionService } from '../services/subscription.service.js';

@RequireRoles('admin')
@Controller('admin/plans')
export class AdminPlansController {
  constructor(private readonly subscriptions: SubscriptionService) {}
  /** For future payments only (SUB-02). */
  @Put('business') price(@CurrentUser() me: AuthUser, @Body() dto: PlanPriceDto) { return this.subscriptions.setPrice(me.id, dto.monthlyPrice); }
}
