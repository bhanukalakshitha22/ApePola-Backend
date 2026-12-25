import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { PickupDto } from '../../stores/dtos/stores.dto.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { CourierDto, DeliverySettingsDto } from '../dtos/delivery.dto.js';
import { DeliveryService } from '../services/delivery.service.js';

@Controller('seller')
export class SellerDeliveryController {
  constructor(private readonly delivery: DeliveryService, private readonly sellers: ApplicationsService, private readonly stores: StoresService) {}
  @Get('couriers') couriers() { return this.delivery.couriers(); }
  @Get('delivery') async settings(@CurrentUser() me: AuthUser) { return this.delivery.settings(await this.store(me)); }
  @Put('delivery') async save(@CurrentUser() me: AuthUser, @Body() dto: DeliverySettingsDto) { return this.delivery.saveSettings(await this.store(me), dto); }

  /** The places are shown in GET seller/store. */
  @Post('pickup-locations') async add(@CurrentUser() me: AuthUser, @Body() dto: PickupDto) { return this.stores.savePickup(await this.store(me), dto); }
  @Put('pickup-locations/:id') async change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PickupDto) { return this.stores.savePickup(await this.store(me), dto, id); }
  @Delete('pickup-locations/:id') @HttpCode(204) async remove(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string) { await this.stores.removePickup(await this.store(me), id); }

  private async store(me: AuthUser) { return this.stores.idOf(await this.sellers.approvedBusinessId(me.id)); }
}

@RequireRoles('admin')
@Controller('admin/couriers')
export class AdminCouriersController {
  constructor(private readonly delivery: DeliveryService) {}
  @Get() list() { return this.delivery.couriers(true); }
  @Post() add(@CurrentUser() me: AuthUser, @Body() dto: CourierDto) { return this.delivery.saveCourier(me.id, dto); }
  @Put(':id') change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CourierDto) { return this.delivery.saveCourier(me.id, dto, id); }
}
