import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Trim } from '../../../common/validators/index.js';

/** English is needed. Without a translation, people see the English text. */
class PolicyTitleDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(150) en: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) si?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) ta?: string;
}
class PolicyContentDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(60_000) en: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60_000) si?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60_000) ta?: string;
}
/** Plain text with simple headings and lists. The website never shows it as HTML. */
export class PolicyDto {
  @IsObject() @ValidateNested() @Type(() => PolicyTitleDto) title: PolicyTitleDto;
  @IsObject() @ValidateNested() @Type(() => PolicyContentDto) content: PolicyContentDto;
  /** The version that was changed, or 0 for a new page. Then a colleague's newer text is never replaced by accident. */
  @IsOptional() @IsInt() @Min(0) version?: number;
}
