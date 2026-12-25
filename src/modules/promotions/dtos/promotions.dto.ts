import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDate, IsEnum, IsInt, IsNumber, IsOptional, Matches, Max, Min } from 'class-validator';
import { PromoType } from '../enums/promo-type.enum.js';

export const toCode = (v: unknown) => (typeof v === 'string' ? v.trim().toUpperCase() : v);
export class PromoCodeDto {
  @Transform(({ value }) => toCode(value)) @Matches(/^[A-Z0-9]{3,20}$/, { message: 'Use 3 to 20 letters and numbers.' }) code: string;
  @IsEnum(PromoType) type: PromoType;
  /** A percentage or an amount in rupees. Use 0 for free delivery. */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) value: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) minOrder?: number | null;
  @IsOptional() @IsInt() @Min(1) usageLimit?: number | null;
  @IsOptional() @IsInt() @Min(1) perUserLimit?: number | null;
  @Type(() => Date) @IsDate() startsAt: Date;
  @Type(() => Date) @IsDate() endsAt: Date;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
