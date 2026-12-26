import { IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { IsMobile, toMobile, Trim } from '../../../common/validators/index.js';
import { Language } from '../enums/language.enum.js';

export class UpdateProfileDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(100) name?: string;
  @IsOptional() @IsEnum(Language) language?: Language;
}
export class AddressDto {
  /** For example "Home" or "Office". */
  @Trim() @IsString() @IsNotEmpty() @MaxLength(40) label: string;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100) receiverName: string;
  @toMobile() @IsMobile() phone: string;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(300) line: string;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(80) town: string;
  @IsInt() districtId: number;
  @IsOptional() @IsBoolean() isDefault?: boolean;
}
export class UserFilterDto extends PageDto {
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['active', 'suspended', 'staff']) status?: 'active' | 'suspended' | 'staff';
}
