import { Type } from 'class-transformer';
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';

export class CatalogFilterDto extends PageDto {
  /** Words in any of the three languages. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  /** The slug of a category or a subcategory. */
  @IsOptional() @IsString() @MaxLength(100) category?: string;
  /** The slug of a shop. */
  @IsOptional() @IsString() @MaxLength(100) store?: string;
  @IsOptional() @Type(() => Number) @IsInt() provinceId?: number;
  @IsOptional() @Type(() => Number) @IsInt() districtId?: number;
  @IsOptional() @Type(() => Number) @IsInt() townId?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) minPrice?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) maxPrice?: number;
  /** For example 4: an average of 4 stars or more. */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5) minRating?: number;
  @IsOptional() @IsIn(['in-stock', 'order-ahead', 'on-sale']) availability?: 'in-stock' | 'order-ahead' | 'on-sale';
  @IsIn(['newest', 'popular', 'rating', 'price-low', 'price-high']) sort: 'newest' | 'popular' | 'rating' | 'price-low' | 'price-high' = 'newest';
}
