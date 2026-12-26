import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PageDto, ReasonDto } from '../../../common/dtos/page.dto.js';
import { Files, SentFileDto } from '../../../common/files.js';
import { Trim } from '../../../common/validators/index.js';
import { ConversationStatus, ReportStatus } from '../enums/chat.enums.js';

const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };
export class StartChatDto {
  @IsUUID() businessId: string;
  /** What you are in this chat. Only the supplier can send quotations. */
  @IsIn(['buyer', 'supplier']) as: 'buyer' | 'supplier' = 'buyer';
  @Text(4000) text: string;
}
/** Text, one of your products, files, or all of them. */
export class SendMessageDto {
  @IsOptional() @Trim() @IsString() @MaxLength(4000) text?: string;
  @IsOptional() @IsUUID() productId?: string;
  @Files() files?: SentFileDto[];
}
export class ConversationFilterDto extends PageDto {
  @IsOptional() @IsEnum(ConversationStatus) status?: ConversationStatus;
  @IsOptional() @IsIn(['buyer', 'supplier']) as?: 'buyer' | 'supplier';
  @IsOptional() @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value)) @IsBoolean() unread?: boolean;
  /** The other business, the subject, or words in the messages. */
  @IsOptional() @Trim() @IsString() @MaxLength(100) q?: string;
}
/** Newest first. `before` loads older messages, `after` loads what is new. Both are the `seq` of a message. */
export class MessagePageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) before?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) after?: number;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) size: number = 50;
}
export class ReadDto { @IsInt() @Min(1) seq: number; }
export class ReportDto extends ReasonDto { @IsOptional() @IsUUID() conversationId?: string; }
export class ReportFilterDto extends PageDto { @IsOptional() @IsEnum(ReportStatus) status?: ReportStatus; }
