import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDate, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Trim } from '../../../common/validators/index.js';

/** English is needed. Without a translation, people see the English text. */
class TitleDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(150) en: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) si?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) ta?: string;
}
const toDate = () => Transform(({ value }) => (value === '' || value == null ? null : new Date(value)));

/** A change can come without a new picture. */
export class BannerDto {
  @IsObject() @ValidateNested() @Type(() => TitleDto) title: TitleDto;
  @IsOptional() @IsUUID() fileKey?: string;
  /** A page of the website, such as /shop?category=clothing. Never another website. */
  @IsOptional() @Matches(/^\/(?![/\\])[^\s\\]{0,300}$/, { message: 'Use a page of ApePola, such as /shop.' }) link?: string;
  @IsOptional() @IsInt() @Min(0) @Max(1000) position?: number;
  @IsOptional() @toDate() @IsDate() startsAt?: Date | null;
  @IsOptional() @toDate() @IsDate() endsAt?: Date | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
/** The whole list, in the order of the home page. */
export class FeaturedDto { @IsArray() @ArrayMaxSize(24) @ArrayUnique() @IsUUID(undefined, { each: true }) productIds: string[]; }
