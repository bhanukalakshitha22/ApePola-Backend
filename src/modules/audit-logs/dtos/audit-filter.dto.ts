import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';

export class AuditFilterDto extends PageDto {
  @IsOptional() @IsString() @MaxLength(50) entityType?: string;
  @IsOptional() @IsString() @MaxLength(100) entityId?: string;
}
