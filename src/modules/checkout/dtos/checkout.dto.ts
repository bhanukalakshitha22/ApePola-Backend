import { IsEmail, IsEnum, IsOptional, MaxLength } from 'class-validator';
import { IsMobile, toMobile, Trim } from '../../../common/validators/index.js';
import { PayMethod } from '../../payments/enums/payments.enums.js';

/** PayHere needs both. They are asked only when the account does not have them. */
export class PayerDto {
  @IsOptional() @Trim() @IsEmail() @MaxLength(100) email?: string;
  @IsOptional() @toMobile() @IsMobile() phone?: string;
}
export class PayOrderDto extends PayerDto { @IsEnum(PayMethod) method: PayMethod; }
