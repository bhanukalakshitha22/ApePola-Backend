import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Text, Trim } from '../../../common/validators/index.js';
import { ReviewKind, ReviewSort, ReviewState, ShopList } from '../enums/reviews.enums.js';

export class ReviewDto {
  @IsUUID() parcelId: string;
  @IsUUID() productId: string;
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @Text(2000) text?: string;
}
export class ReplyDto { @Text(2000) text: string; }
/** Newest first, unless the customer chooses something else (REV-10). */
export class ReviewListDto extends PageDto { @IsEnum(ReviewSort) sort: ReviewSort = ReviewSort.Newest; }
/** With `list=to-answer`, only reviews with words that the shop has not answered. */
export class ShopReviewsDto extends PageDto { @IsOptional() @IsEnum(ShopList) list?: ShopList; }
export class ReviewFilterDto extends PageDto {
  @IsOptional() @IsEnum(ReviewKind) kind?: ReviewKind;
  @IsOptional() @IsEnum(ReviewState) state?: ReviewState;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(5) stars?: number;
  /** Words in the review, a product, a shop, a business or the name of the writer. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
