import { IsBoolean, IsInt, IsOptional, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { Text } from '../../../common/validators/index.js';

export class ChangeCategoryDto {
  @IsOptional() @Text(80) nameEn?: string;
  @IsOptional() @Text(80) nameSi?: string;
  @IsOptional() @Text(80) nameTa?: string;
  /** Sellers cannot choose it, and customers do not see its products (PRD-09). */
  @IsOptional() @IsBoolean() isRestricted?: boolean;
  @IsOptional() @IsBoolean() needsFoodDetails?: boolean;
  /** Fresh food can be returned for 24 hours only (D4). Used for new orders. */
  @IsOptional() @IsBoolean() isFresh?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1000) position?: number;
}
/** The slug is in web addresses, so it never changes. */
export class NewCategoryDto extends ChangeCategoryDto {
  @IsOptional() @IsUUID() parentId?: string;
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/) @MaxLength(60) slug: string;
  @Text(80) declare nameEn: string;
  @Text(80) declare nameSi: string;
  @Text(80) declare nameTa: string;
}
