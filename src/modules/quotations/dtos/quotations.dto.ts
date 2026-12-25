import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Trim } from '../../../common/validators/index.js';

const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };
const Price = () => (target: object, key: string) => { IsNumber({ maxDecimalPlaces: 2 })(target, key); Min(0.01)(target, key); Max(10_000_000)(target, key); };
class ItemDto {
  /** One of the supplier's wholesale offers. Then the name and unit can be left out. */
  @IsOptional() @IsUUID() offerId?: string | null;
  @IsOptional() @Text(200) name?: string;
  @IsOptional() @Text(40) unit?: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(10_000_000) quantity: number;
}
export class InquiryItemDto extends ItemDto { @IsOptional() @Price() targetPrice?: number | null; }
export class QuotationItemDto extends ItemDto { @Price() unitPrice: number; }
export class InquiryDto {
  @IsUUID() supplierId: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => InquiryItemDto) items: InquiryItemDto[];
  @IsOptional() @Text(1000) customisation?: string | null;
  @IsOptional() @IsDateString({ strict: true }) @MaxLength(10) neededBy?: string | null;
  @IsInt() deliveryDistrictId: number;
  @IsOptional() @Text(2000) notes?: string | null;
}
export class QuotationDto {
  @IsOptional() @IsUUID() inquiryId?: string | null;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => QuotationItemDto) items: QuotationItemDto[];
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10_000_000) deliveryCharge: number;
  @IsInt() @Min(0) @Max(365) productionDays: number;
  /** For example "50% advance, 50% on delivery". ApePola shows it, but does not collect the money. */
  @Text(300) paymentTerms: string;
  @Text(300) deliveryTerms: string;
  @IsOptional() @Text(2000) notes?: string | null;
  /** The last day to accept it. */
  @IsDateString({ strict: true }) @MaxLength(10) validUntil: string;
}
export class DeclineDto { @IsOptional() @Text(1000) reason?: string; }
