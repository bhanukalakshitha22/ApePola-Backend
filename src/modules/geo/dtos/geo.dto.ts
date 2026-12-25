import { IsInt } from 'class-validator';
import { Text } from '../../../common/validators/index.js';

export class TownNamesDto { @Text(80) nameEn: string; @Text(80) nameSi: string; @Text(80) nameTa: string; }
export class NewTownDto extends TownNamesDto { @IsInt() districtId: number; }
