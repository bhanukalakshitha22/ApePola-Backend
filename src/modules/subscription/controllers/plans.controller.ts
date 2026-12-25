import { Controller, Get } from '@nestjs/common';
import { Public } from '../../../common/decorators/index.js';
import { SubscriptionService } from '../services/subscription.service.js';

@Public()
@Controller('plans')
export class PlansController {
  constructor(private readonly subscriptions: SubscriptionService) {}
  @Get() plans() { return this.subscriptions.plans(); }
}
