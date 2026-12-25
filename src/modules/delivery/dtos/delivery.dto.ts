import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsInt, IsNotEmpty, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Trim } from '../../../common/validators/index.js';

const Charge = (min = 0) => (target: object, key: string) => { IsNumber({ maxDecimalPlaces: 2 })(target, key); Min(min)(target, key); Max(1_000_000)(target, key); };
const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };

export class DeliveryAreaDto {
  @IsInt() districtId: number;
  @Charge() charge: number;
  /** For example "Next day". */
  @Text(60) time: string;
}
export class OwnDeliveryDto {
  @IsBoolean() enabled: boolean;
  /** Free when the products from this shop cost this much. */
  @IsOptional() @Charge(1) freeAbove?: number | null;
  @IsArray() @ArrayMaxSize(25) @ArrayUnique((a: DeliveryAreaDto) => a.districtId) @ValidateNested({ each: true }) @Type(() => DeliveryAreaDto) areas: DeliveryAreaDto[];
}
export class CourierChoiceDto {
  @IsBoolean() enabled: boolean;
  @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID('all', { each: true }) courierIds: string[];
}
export class PickupChoiceDto { @IsBoolean() enabled: boolean; }
export class DeliverySettingsDto {
  @IsObject() @ValidateNested() @Type(() => OwnDeliveryDto) own: OwnDeliveryDto;
  @IsObject() @ValidateNested() @Type(() => CourierChoiceDto) courier: CourierChoiceDto;
  @IsObject() @ValidateNested() @Type(() => PickupChoiceDto) pickup: PickupChoiceDto;
}
/** Leave a charge out if the courier does not go there. */
export class CourierDto {
  @Text(100) name: string;
  @IsOptional() @Charge() sameDistrictCharge?: number | null;
  @IsOptional() @Charge() sameProvinceCharge?: number | null;
  @IsOptional() @Charge() islandwideCharge?: number | null;
  @IsOptional() @Text(60) sameDistrictTime?: string | null;
  @IsOptional() @Text(60) sameProvinceTime?: string | null;
  @IsOptional() @Text(60) islandwideTime?: string | null;
  /** Leave this out for all of Sri Lanka. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsInt({ each: true }) provinceIds?: number[] | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
