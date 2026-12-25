import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { TransactionService } from '../../../services/database/transaction.service.js';
import { AuditLogsService } from '../../audit-logs/services/audit-logs.service.js';
import type { NewTownDto, TownNamesDto } from '../dtos/geo.dto.js';
import { GeoRepository } from '../repository/geo.repository.js';

type Names = { nameEn: string; nameSi: string; nameTa: string };
const names = (x: Names) => ({ en: x.nameEn, si: x.nameSi, ta: x.nameTa });

@Injectable()
export class GeoService {
  constructor(private readonly geo: GeoRepository, private readonly audit: AuditLogsService, private readonly tx: TransactionService) {}
  async tree() {
    const [provinces, districts, towns] = await Promise.all([this.geo.provinces(), this.geo.districts(), this.geo.towns()]);
    return provinces.map((p) => ({
      id: p.id, name: names(p),
      districts: districts.filter((d) => d.provinceId === p.id).map((d) => ({
        id: d.id, slug: d.slug, name: names(d), towns: towns.filter((t) => t.districtId === d.id).map((t) => ({ id: t.id, name: names(t) })),
      })),
    }));
  }
  /** District ID to province ID. */
  async provinceOfDistrict() { return new Map((await this.geo.districts()).map((d) => [d.id, d.provinceId])); }
  async nameOf(districtId: number) { return names((await this.geo.districts()).find((d) => d.id === districtId)!); }
  async checkDistrict(id: number) {
    if (!(await this.geo.hasDistrict(id))) throw new BadRequestException({ code: 'DISTRICT_NOT_FOUND', message: 'Choose a district from the list.' });
  }
  // ---- administrator ----
  async addTown(by: string, d: NewTownDto) {
    await this.checkDistrict(d.districtId);
    return this.saveTown(by, d.districtId, d, null);
  }
  async renameTown(by: string, id: number, d: TownNamesDto) {
    const town = (await this.geo.towns()).find((t) => t.id === id);
    if (!town) throw new NotFoundException({ code: 'TOWN_NOT_FOUND', message: 'This town does not exist.' });
    return this.saveTown(by, town.districtId, d, id);
  }
  private saveTown(by: string, districtId: number, d: TownNamesDto, id: number | null) {
    return this.tx.run(async () => {
      await this.tx.lock(`towns:${districtId}`);
      if ((await this.geo.towns()).some((t) => t.districtId === districtId && t.id !== id && t.nameEn.toLowerCase() === d.nameEn.toLowerCase())) throw new ConflictException({ code: 'TOWN_EXISTS', message: 'This district already has a town with this name.' });
      const townNames = { nameEn: d.nameEn, nameSi: d.nameSi, nameTa: d.nameTa };
      const townId = id ?? (await this.geo.nextTownId());
      await (id ? this.geo.updateTown(id, townNames) : this.geo.addTown({ id: townId, districtId, ...townNames }));
      await this.audit.record(by, `town.${id ? 'change' : 'add'}`, 'town', String(townId), d.nameEn);
      return { id: townId, districtId, name: names(townNames) };
    });
  }
  async checkTown(id: number, districtId: number) {
    if (!(await this.geo.hasTown(id, districtId))) throw new BadRequestException({ code: 'TOWN_NOT_FOUND', message: 'Choose a town in the district of the shop.' });
  }
}
