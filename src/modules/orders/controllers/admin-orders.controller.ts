import { Controller, Get, Param, Query } from '@nestjs/common';
import { RequireRoles } from '../../../common/decorators/index.js';
import { StaffOrderFilterDto } from '../dtos/orders.dto.js';
import { OrdersService } from '../services/orders.service.js';

/** Staff can look at every order. Only the customer, the seller and the clock change one. */
@RequireRoles('admin', 'finance', 'support')
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly orders: OrdersService) {}
  @Get() list(@Query() f: StaffOrderFilterDto) { return this.orders.search(f); }
  @Get(':number') one(@Param('number') number: string) { return this.orders.forStaff(number); }
}
