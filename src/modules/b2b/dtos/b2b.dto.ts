import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';
import { BusinessType, UNITS } from '../enums/b2b.enums.js';

const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };
export class ProfileDto {
  @IsEnum(BusinessType) type: BusinessType;
  @IsOptional() @Text(1000) about?: string | null;
}
export class WholesaleTierDto {
  @IsInt() @Min(1) @Max(10_000_000) minQty: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) unitPrice: number;
}
export class OfferDto {
  /** One of your products. Or leave it out, and send a name and a unit. */
  @IsOptional() @IsUUID() productId?: string | null;
  @IsOptional() @Text(120) name?: string | null;
  @IsOptional() @IsIn(UNITS) unit?: string | null;
  /** The first quantity is the smallest order. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => WholesaleTierDto) tiers: WholesaleTierDto[];
  @IsInt() @Min(0) @Max(365) productionDays: number;
  @IsOptional() @IsInt() @Min(1) @Max(100_000_000) monthlyCapacity?: number | null;
  @IsOptional() @Text(300) customisation?: string | null;
  @IsOptional() @IsBoolean() isHidden?: boolean;
}
export class DirectoryDto extends PageDto {
  /** A business, a product, or an offer. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  /** The slug of a main category. */
  @IsOptional() @IsString() @MaxLength(80) category?: string;
  @IsOptional() @Type(() => Number) @IsInt() districtId?: number;
}
