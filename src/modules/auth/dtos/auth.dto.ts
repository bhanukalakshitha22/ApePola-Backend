import { IsEnum, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { IsContact, Trim } from '../../../common/validators/index.js';
import { Language } from '../../users/enums/language.enum.js';

export class ContactDto {
  /** An email or a Sri Lankan mobile number. */
  @Trim() @IsContact() contact: string;
}
export class RegisterDto extends ContactDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) name: string;
  @IsString() @MinLength(8) @MaxLength(128) password: string;
  @IsEnum(Language) language: Language = Language.English;
}
export class CodeDto { @Trim() @Matches(/^\d{6}$/, { message: 'Enter the 6 digits.' }) code: string; }
export class ContactCodeDto extends ContactDto { @Trim() @Matches(/^\d{6}$/, { message: 'Enter the 6 digits.' }) code: string; }
export class LoginDto extends ContactDto { @IsString() @MaxLength(128) password: string; }
export class ResetPasswordDto extends ContactCodeDto { @IsString() @MinLength(8) @MaxLength(128) password: string; }
export class ChangePasswordDto {
  @IsString() @MaxLength(128) current: string;
  @IsString() @MinLength(8) @MaxLength(128) password: string;
}
