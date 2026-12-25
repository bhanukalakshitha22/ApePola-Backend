import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { toCode } from '../../promotions/dtos/promotions.dto.js';

export const MAX_LINES = 100;
export class QuantityDto { @IsInt() @Min(1) @Max(1_000_000) quantity: number; }
/** `variantId` is the ID of the option, from "options" on the product page. */
export class CartLineDto extends QuantityDto { @IsUUID() variantId: string; }
export class CartLinesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_LINES) @ArrayUnique((l: CartLineDto) => l.variantId) @ValidateNested({ each: true }) @Type(() => CartLineDto) items: CartLineDto[];
}
/** `key` comes from "deliveryOptions", for example "own" or "courier:…". */
export class DeliveryChoiceDto {
  @IsUUID() storeId: string;
  @Matches(/^(own|(courier|pickup):[0-9a-f-]{36})$/) key: string;
}
export class QuoteDto {
  @IsOptional() @IsInt() districtId?: number;
  @IsOptional() @Transform(({ value }) => toCode(value)) @IsString() @MaxLength(20) promoCode?: string;
  /** For a shop that is left out, the cheapest home delivery is used. */
  @IsOptional() @IsArray() @ArrayMaxSize(MAX_LINES) @ArrayUnique((d: DeliveryChoiceDto) => d.storeId) @ValidateNested({ each: true }) @Type(() => DeliveryChoiceDto) delivery?: DeliveryChoiceDto[];
}
export class VisitorQuoteDto extends QuoteDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_LINES) @ArrayUnique((l: CartLineDto) => l.variantId) @ValidateNested({ each: true }) @Type(() => CartLineDto) items: CartLineDto[];
}
