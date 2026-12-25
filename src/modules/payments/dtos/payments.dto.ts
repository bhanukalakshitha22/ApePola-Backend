import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';
import { PaymentStatus, RefundStatus, SlipStatus } from '../enums/payments.enums.js';

const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };
export class BankDetailsDto {
  @Text(100) bank: string;
  @Text(100) branch: string;
  @Text(100) accountName: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value)) @Matches(/^\d{6,20}$/, { message: 'Enter the account number, only digits.' }) accountNumber: string;
}
/** "BOC 123-456" and "boc123456" are the same transfer, so spaces, signs and small letters are removed (PAY-06). */
export class BankReferenceDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : value)) @Matches(/^[A-Z0-9]{4,40}$/, { message: 'Enter the reference number of the bank.' }) bankReference: string;
}
export class FeeDto { @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) fee: number; }
export class PaymentFilterDto extends PageDto {
  @IsOptional() @IsEnum(PaymentStatus) status?: PaymentStatus;
  /** Our reference, PayHere's number, or an order number. */
  @IsOptional() @Trim() @IsString() @MaxLength(40) q?: string;
}
export class RefundFilterDto extends PageDto { @IsOptional() @IsEnum(RefundStatus) status?: RefundStatus; }
export class SlipFilterDto extends PageDto { @IsOptional() @IsEnum(SlipStatus) status?: SlipStatus; }
