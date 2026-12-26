import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, registerDecorator, ValidateNested } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';
import { Badge } from '../enums/badge.enum.js';
import type { OpeningHours } from '../models/store.model.js';

const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const time = /^([01]\d|2[0-3]):[0-5]\d$/;
const IsOpeningHours = () => (target: object, propertyName: string) =>
  registerDecorator({
    name: 'isOpeningHours', target: target.constructor, propertyName, options: { message: 'Write opening hours like {"mon": ["08:00", "17:00"]}.' },
    validator: { validate: (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.entries(v).every(([d, t]) => days.includes(d) && Array.isArray(t) && t.length === 2 && t.every((x) => typeof x === 'string' && time.test(x)) && t[0] < t[1]) },
  });

export class TextsDto {
  @IsOptional() @Trim() @IsString() @MaxLength(3000) en?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(3000) si?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(3000) ta?: string;
}
export class PickupDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(300) address: string;
  @IsInt() districtId: number;
  @IsOptional() @IsOpeningHours() openingHours?: OpeningHours;
}
export class UpdateStoreDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => TextsDto) description?: TextsDto;
  /** A town in the district of the shop. */
  @IsOptional() @IsInt() townId?: number | null;
  @IsOptional() @IsOpeningHours() openingHours?: OpeningHours;
  @IsOptional() @IsBoolean() isClosed?: boolean;
}
export class StoreFilterDto extends PageDto {
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() provinceId?: number;
  @IsOptional() @Type(() => Number) @IsInt() districtId?: number;
  /** Only shops with this badge. */
  @IsOptional() @IsEnum(Badge) badge?: Badge;
}
