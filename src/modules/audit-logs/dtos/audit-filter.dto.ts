import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Trim } from '../../../common/validators/index.js';

export class AuditFilterDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(50) entityType?: string;
  @IsOptional() @IsString() @MaxLength(100) entityId?: string;
  /** The name or email of the person who did it. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
  /** Days in Sri Lanka. */
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
}
