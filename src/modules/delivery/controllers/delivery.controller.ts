import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, Public, RequireRoles } from '../../../common/decorators/index.js';
import { ApplicationsService } from '../../sellers/services/applications.service.js';
import { PickupDto } from '../../stores/dtos/stores.dto.js';
import { StoresService } from '../../stores/services/stores.service.js';
import { CourierDto, DeliverySettingsDto } from '../dtos/delivery.dto.js';
import { DeliveryService } from '../services/delivery.service.js';

@Public()
@Controller('stores')
export class PublicDeliveryController {
  constructor(private readonly delivery: DeliveryService, private readonly stores: StoresService) {}
  /** How customers can get the products of this shop. */
  @Get(':slug/delivery') async ways(@Param('slug') slug: string) { return this.delivery.ways((await this.stores.bySlug(slug)).id); }
}

@Controller('seller')
export class SellerDeliveryController {
  constructor(private readonly delivery: DeliveryService, private readonly sellers: ApplicationsService, private readonly stores: StoresService) {}
  @Get('couriers') couriers() { return this.delivery.couriers(); }
  @Get('delivery') async settings(@CurrentUser() me: AuthUser) { return this.delivery.settings(await this.store(me)); }
  @Put('delivery') async save(@CurrentUser() me: AuthUser, @Body() dto: DeliverySettingsDto) { return this.delivery.saveSettings(await this.store(me), dto); }

  /** What a customer in this district can choose with the saved settings. */
  @Get('delivery/options') async options(@CurrentUser() me: AuthUser, @Query('districtId', ParseIntPipe) districtId: number) {
    const { id, districtId: from } = await this.stores.mine(await this.sellers.approvedBusinessId(me.id));
    return (await this.delivery.options([{ id, districtId: from, productsTotal: 0 }], districtId)).get(id);
  }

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
  @Get() list() { return this.delivery.allCouriers(); }
  @Post() add(@CurrentUser() me: AuthUser, @Body() dto: CourierDto) { return this.delivery.saveCourier(me.id, dto); }
  @Put(':id') change(@CurrentUser() me: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CourierDto) { return this.delivery.saveCourier(me.id, dto, id); }
}
