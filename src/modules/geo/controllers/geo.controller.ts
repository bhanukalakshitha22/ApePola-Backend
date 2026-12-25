import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../../../common/decorators/index.js';
import { GeoService } from '../services/geo.service.js';

@Public()
@Controller('places')
export class GeoController {
  constructor(private readonly geo: GeoService) {}
  /** Provinces, districts and towns in three languages (LOC-02). */
  @Get() @Header('Cache-Control', 'public, max-age=3600')
  tree() { return this.geo.tree(); }
}
