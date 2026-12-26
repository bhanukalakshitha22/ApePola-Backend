import { IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Files, SentFileDto } from '../../../common/files.js';
import { Text, Trim } from '../../../common/validators/index.js';
import { TicketList, TicketPriority, TicketStatus, TicketType } from '../enums/support.enums.js';

export class MessageDto { @Text(5000) text: string; @Files() files?: SentFileDto[]; }
export class NewTicketDto extends MessageDto {
  @IsEnum(TicketType) type: TicketType;
  @Text(150) subject: string;
  /** The parcel it is about, if there is one. */
  @IsOptional() @IsUUID() parcelId?: string;
}
export class TicketFilterDto extends PageDto {
  @IsOptional() @IsEnum(TicketList) list?: TicketList;
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority;
  @IsOptional() @IsIn(['me', 'nobody']) assigned?: 'me' | 'nobody';
  /** A ticket or parcel number, or words of the subject. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
export class HandleTicketDto {
  @IsOptional() @IsEnum(TicketPriority) priority?: TicketPriority;
  @IsOptional() @IsEnum(TicketStatus) status?: TicketStatus;
  /** Someone with the support or administrator role. */
  @IsOptional() @IsUUID() assignedTo?: string;
}
