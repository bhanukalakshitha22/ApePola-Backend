import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsUUID, Max, Min, MaxLength, IsString } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { Files, SentFileDto } from '../../../common/files.js';
import { QueryBoolean, Text, Trim } from '../../../common/validators/index.js';
import { ClaimStatus, Fault, ReturnAnswer, ReturnReason, ReturnStatus, WaitingFor } from '../enums/returns.enums.js';

/** A photo is needed for damage, quality and fresh food (RET-01, D4). */
export class AskReturnDto {
  @IsUUID() parcelId: string;
  @IsUUID() itemId: string;
  @IsInt() @Min(1) quantity: number;
  @IsEnum(ReturnReason) reason: ReturnReason;
  @Text(1000) description: string;
  @Files() files?: SentFileDto[];
}
/** What the shop or support decides. Without an amount, a refund is everything that was paid for these products. */
export class AnswerReturnDto {
  @IsEnum(ReturnAnswer) decision: ReturnAnswer;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) amount?: number;
  @IsOptional() @IsBoolean() withDelivery?: boolean;
  /** The customer must give the product back first. */
  @IsOptional() @IsBoolean() sendBack?: boolean;
  /** Needed to refuse. */
  @IsOptional() @Text(1000) text?: string;
}
/** When the shop says that the courier or the customer did it, it sends the proof as "files" (D5, RET-08). */
export class SellerAnswerDto extends AnswerReturnDto { @IsOptional() @IsEnum(Fault) fault?: Fault; @Files() files?: SentFileDto[]; }
export class SupportDecisionDto extends AnswerReturnDto { @IsOptional() @IsEnum(Fault) fault?: Fault; }
export class AgreeDto { @IsBoolean() agree: boolean; @IsOptional() @Text(1000) text?: string; }
export class ReceivedDto { @IsBoolean() canBeSold: boolean; }
export class ReplacementDto { @IsOptional() @Text(60) trackingNumber?: string; }
export class ReturnFilterDto extends PageDto {
  @IsOptional() @IsEnum(ReturnStatus) status?: ReturnStatus;
  @IsOptional() @IsEnum(WaitingFor) waitingFor?: WaitingFor;
}
export class ReturnOptionsDto { @IsUUID() parcelId: string; }
export class StaffReturnFilterDto extends ReturnFilterDto {
  /** Only the ones that wait for a decision of support. */
  @IsOptional() @QueryBoolean() @IsBoolean() waiting?: boolean;
  /** A return or parcel number. */
  @IsOptional() @Trim() @IsString() @MaxLength(30) q?: string;
}
export class ClaimFilterDto extends PageDto { @IsOptional() @IsEnum(ClaimStatus) status?: ClaimStatus; }
export class ClaimPaidDto { @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) amount: number; @Text(100) reference: string; }
