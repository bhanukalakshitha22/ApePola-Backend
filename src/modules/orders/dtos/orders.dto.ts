import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateNested } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { IsMobile, toMobile, Trim } from '../../../common/validators/index.js';
import { QuoteDto } from '../../cart/dtos/cart.dto.js';
import { Language } from '../../users/enums/language.enum.js';
import { PaymentMethod, SuborderStatus } from '../enums/orders.enums.js';
import { OmitType } from '@nestjs/swagger';

const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };

/** Used only for this order and never saved as an address (CHK-08, CHK-10). */
export class GiftDto {
  @Text(100) name: string;
  @toMobile() @IsMobile() phone: string;
  @Text(300) line: string;
  @Text(80) town: string;
  @IsInt() districtId: number;
  @IsOptional() @Trim() @IsString() @MaxLength(200) message?: string;
  @IsBoolean() hidePrices: boolean;
}
export class PlaceOrderDto extends OmitType(QuoteDto, ['districtId'] as const) {
  /** A new random UUID for each checkout. Sending the same one again never makes a second order (CHK-07). */
  @IsUUID() requestKey: string;
  /** "version" of the last quote. It proves that the customer saw these prices (CHK-04). */
  @IsString() @MaxLength(64) version: string;
  /** Not needed for a gift, or when everything is picked up. */
  @IsOptional() @IsUUID() addressId?: string;
  @IsOptional() @ValidateNested() @Type(() => GiftDto) gift?: GiftDto;
  @IsEnum(PaymentMethod) paymentMethod: PaymentMethod;
  @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
}
export class OrderFilterDto extends PageDto {
  @IsOptional() @IsEnum(SuborderStatus) status?: SuborderStatus;
  /** An order number, or the start of one. */
  @IsOptional() @Trim() @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value)) @Matches(/^[A-Z0-9-]{0,30}$/) q?: string;
}
export class StaffOrderFilterDto extends PageDto {
  @IsOptional() @IsIn(['paid', 'unpaid', 'cancelled']) show?: 'paid' | 'unpaid' | 'cancelled';
  @IsOptional() @IsEnum(SuborderStatus) status?: SuborderStatus;
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
/** Needed only for a courier (DEL-05). */
export class SendParcelDto { @IsOptional() @Text(60) trackingNumber?: string; }
/** One proof: the customer's code, the receiver's name, or a photo as "file" (DEL-07). A pickup always needs the code (DEL-06). */
export class DeliveredDto {
  @IsOptional() @Matches(/^\d{4}$/) code?: string;
  @IsOptional() @Text(100) receivedBy?: string;
  @IsOptional() @IsUUID() fileKey?: string;
}
export class LanguageDto { @IsOptional() @IsEnum(Language) language?: Language; }
