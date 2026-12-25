import { Type } from 'class-transformer';
import { IsDate, IsNumber, IsUUID, Max, Min } from 'class-validator';

const Rate = () => (target: object, key: string) => { IsNumber({ maxDecimalPlaces: 2 })(target, key); Min(0)(target, key); Max(50)(target, key); };
export class RatesDto {
  /** Up to and including this amount, the first rate is used (D17). */
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10_000_000) orderLimit: number;
  @Rate() rateUpToLimit: number;
  @Rate() rateAboveLimit: number;
}
export class SpecialRatesDto extends RatesDto {
  @IsUUID() storeId: string;
  @Type(() => Date) @IsDate() endsAt: Date;
}
