import { IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';
import { WholesaleStatus } from '../enums/wholesale-orders.enums.js';

export class WholesaleFilterDto extends PageDto {
  @IsOptional() @IsIn(['buyer', 'supplier']) as?: 'buyer' | 'supplier';
  @IsOptional() @IsEnum(WholesaleStatus) status?: WholesaleStatus;
}
export class BusinessReviewDto {
  @IsInt() @Min(1) @Max(5) rating: number;
  @IsOptional() @Trim() @IsString() @IsNotEmpty() @MaxLength(2000) text?: string;
}
export class ReplyDto { @Trim() @IsString() @IsNotEmpty() @MaxLength(2000) text: string; }
