import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Files, SentFileDto } from '../../../common/files.js';
import { Text } from '../../../common/validators/index.js';
import { DeliveryMethod } from '../../delivery/enums/delivery-method.enum.js';
import { PaymentMethod } from '../../orders/enums/orders.enums.js';
import { RequestStatus, WaitingFor } from '../enums/custom-orders.enums.js';

const Options = () => (target: object, key: string) => {
  Transform(({ value }) => (value === undefined ? [] : Array.isArray(value) ? value.map((v: unknown) => (typeof v === 'string' ? v.trim() : v)).filter((v: unknown) => v !== '') : value))(target, key);
  IsArray()(target, key); ArrayMaxSize(12)(target, key); ArrayUnique()(target, key);
};
const MAX_QTY = 100_000;

export class CustomSettingsDto {
  @IsBoolean() isEnabled: boolean;
  @IsInt() @Min(1) @Max(MAX_QTY) minQty: number;
  @Options() options: string[];
  @IsInt() @Min(0) @Max(365) usualDays: number;
}
/** Changing a request sends everything again, except the product and the files. */
export class ChangeRequestDto {
  @IsInt() @Min(1) @Max(MAX_QTY) quantity: number;
  @Options() options: string[];
  @Text(3000) requirements: string;
  @IsDateString({ strict: true }) neededBy: string;
  @IsUUID() addressId: string;
}
/** With up to 5 files (CUS-02). */
export class NewRequestDto extends ChangeRequestDto { @IsUUID() productId: string; @Files() files?: SentFileDto[]; }
export class OfferDto {
  @Text(120) name: string;
  @IsInt() @Min(1) @Max(MAX_QTY) quantity: number;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) unitPrice: number;
  @Text(2000) customization: string;
  @IsInt() @Min(0) @Max(365) preparationDays: number;
  @IsEnum(DeliveryMethod) deliveryMethod: DeliveryMethod;
  @IsOptional() @IsUUID() courierId?: string;
  @IsOptional() @IsUUID() pickupLocationId?: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1_000_000) deliveryCharge: number;
  @IsOptional() @Text(100) deliveryTime?: string;
  @IsOptional() @Text(1000) note?: string;
  @IsDateString({ strict: true }) validUntil: string;
}
export class QuestionDto { @Text(1000) text: string; }
export class CustomCheckoutDto { @IsEnum(PaymentMethod) paymentMethod: PaymentMethod; }
export class CustomFilterDto extends PageDto { @IsOptional() @IsEnum(RequestStatus) status?: RequestStatus; @IsOptional() @IsEnum(WaitingFor) waitingFor?: WaitingFor; }
