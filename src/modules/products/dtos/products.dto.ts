import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';
import { AvailabilityType, ChangeStatus, ProductStatus } from '../enums/products.enums.js';

const Price = () => (target: object, key: string) => { IsNumber({ maxDecimalPlaces: 2 })(target, key); Min(1)(target, key); Max(10_000_000)(target, key); };
const Whole = (min: number, max: number) => (target: object, key: string) => { IsInt()(target, key); Min(min)(target, key); Max(max)(target, key); };

export class ProductTextDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(120) name: string;
  @Trim() @IsString() @MaxLength(5000) description: string = '';
}
/** At least one language. The website shows the one that exists (PRD-02). */
export class ProductTextsDto {
  @IsOptional() @IsObject() @ValidateNested() @Type(() => ProductTextDto) en?: ProductTextDto;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => ProductTextDto) si?: ProductTextDto;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => ProductTextDto) ta?: ProductTextDto;
}
export class VariantDto {
  /** Send the ID when you change an option that already exists. */
  @IsOptional() @IsUUID() id?: string;
  /** Leave this out for a product without options. */
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(60) name?: string | null;
  /** Only when this option has its own price. */
  @IsOptional() @Price() price?: number | null;
  /** Only for a new option. Later, use the stock address, which asks for a reason (INV-02). */
  @IsOptional() @Whole(0, 1_000_000) stock?: number;
  /** We tell you when the stock is below this. 0 means never. */
  @IsOptional() @Whole(0, 1_000_000) lowStockLevel?: number;
}
export class TierDto {
  @Whole(2, 1_000_000) minQty: number;
  @Price() unitPrice: number;
}
export class AvailabilityDto {
  @IsEnum(AvailabilityType) type: AvailabilityType;
  /** Days to pack, to make, or until it can be sent. */
  @IsOptional() @Whole(0, 180) days?: number | null;
  @IsOptional() @Whole(1, 720) noticeHours?: number | null;
  /** 0 is Sunday, 6 is Saturday. */
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) harvestWeekdays?: number[] | null;
  @IsOptional() @Whole(1, 12) seasonFromMonth?: number | null;
  @IsOptional() @Whole(1, 12) seasonToMonth?: number | null;
}
export class CreateProductDto {
  @IsObject() @ValidateNested() @Type(() => ProductTextsDto) texts: ProductTextsDto;
  /** A subcategory. */
  @IsUUID() categoryId: string;
  /** For example "kg" or "piece". */
  @Trim() @IsString() @IsNotEmpty() @MaxLength(40) unit: string;
  @Price() price: number;
  @IsOptional() @Price() discountPrice?: number | null;
  @IsOptional() @Whole(1, 1_000_000) minQty?: number;
  @IsOptional() @Whole(1, 1_000_000) maxQty?: number;
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(40) optionName?: string | null;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => VariantDto) variants?: VariantDto[];
  @IsOptional() @IsBoolean() tiersEnabled?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => TierDto) tiers?: TierDto[];
  @IsOptional() @IsObject() @ValidateNested() @Type(() => AvailabilityDto) availability?: AvailabilityDto;
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(2000) ingredients?: string | null;
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(200) shelfLife?: string | null;
}
/** Send only what changes. A list replaces the whole old list. */
export class UpdateProductDto extends PartialType(CreateProductDto) {
  /** IDs of uploaded photos, in the order to show them. The first one is the main photo. */
  @IsOptional() @IsArray() @ArrayMaxSize(8) @ArrayUnique() @IsUUID('all', { each: true }) images?: string[];
}
export class SetStockDto {
  /** The new number, after counting. Send this or `change`. */
  @IsOptional() @Whole(0, 1_000_000) stock?: number;
  /** Add (5) or take away (-2). Better than `stock`, because an order at the same moment is not lost. */
  @IsOptional() @Whole(-1_000_000, 1_000_000) change?: number;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200) reason: string;
}
export class SellerProductFilterDto extends PageDto {
  @IsOptional() @IsEnum(ProductStatus) status?: ProductStatus;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  /** "low": below the level that the seller chose, or sold out. */
  @IsOptional() @IsIn(['low']) stock?: 'low';
}
export class ChangeFilterDto extends PageDto {
  @IsEnum(ChangeStatus) status: ChangeStatus = ChangeStatus.Waiting;
  /** A part of the product's or the shop's name. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
