import { IsEmail, IsEnum, IsOptional, MaxLength } from 'class-validator';
import { IsMobile, toMobile, Trim } from '../../../common/validators/index.js';
import { PayMethod } from '../../payments/enums/payments.enums.js';
import { Language } from '../../users/enums/language.enum.js';

/** PayHere needs both. They are asked only when the account does not have them. */
export class PayerDto {
  @IsOptional() @Trim() @IsEmail() @MaxLength(100) email?: string;
  @IsOptional() @toMobile() @IsMobile() phone?: string;
}
export class PayOrderDto extends PayerDto {
  @IsEnum(PayMethod) method: PayMethod;
  /** The language of the page, so PayHere brings the customer back to the same one. */
  @IsOptional() @IsEnum(Language) language?: Language;
}
