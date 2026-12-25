import { Body, Controller, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import { AuthUser } from '../../../common/auth-user.js';
import { CurrentUser, RequireRoles } from '../../../common/decorators/index.js';
import { NewTownDto, TownNamesDto } from '../dtos/geo.dto.js';
import { GeoService } from '../services/geo.service.js';

/** Provinces and districts never change, so only towns can be added or renamed (ADM-01). */
@RequireRoles('admin')
@Controller('admin/towns')
export class AdminGeoController {
  constructor(private readonly geo: GeoService) {}
  @Post() add(@CurrentUser() me: AuthUser, @Body() dto: NewTownDto) { return this.geo.addTown(me.id, dto); }
  @Put(':id') rename(@CurrentUser() me: AuthUser, @Param('id', ParseIntPipe) id: number, @Body() dto: TownNamesDto) { return this.geo.renameTown(me.id, id, dto); }
}
