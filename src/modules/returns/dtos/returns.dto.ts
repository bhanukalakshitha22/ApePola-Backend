import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsInt, IsNumber, IsOptional, IsUUID, Max, Min, MaxLength, IsString } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { FormBoolean, Text, Trim } from '../../../common/validators/index.js';
import { ClaimStatus, Fault, ReturnAnswer, ReturnReason, ReturnStatus } from '../enums/returns.enums.js';

/** Form data with up to 5 "files". A photo is needed for damage, quality and fresh food (RET-01, D4). */
export class AskReturnDto {
  @IsUUID() parcelId: string;
  @IsUUID() itemId: string;
  @Type(() => Number) @IsInt() @Min(1) quantity: number;
  @IsEnum(ReturnReason) reason: ReturnReason;
  @Text(1000) description: string;
}
/** What the shop or support decides. Without an amount, a refund is everything that was paid for these products. */
export class AnswerReturnDto {
  @IsEnum(ReturnAnswer) decision: ReturnAnswer;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) amount?: number;
  @IsOptional() @FormBoolean() @IsBoolean() withDelivery?: boolean;
  /** The customer must give the product back first. */
  @IsOptional() @FormBoolean() @IsBoolean() sendBack?: boolean;
  /** Needed to refuse. */
  @IsOptional() @Text(1000) text?: string;
}
/** Form data. When the shop says that the courier or the customer did it, it sends the proof as "files" (D5, RET-08). */
export class SellerAnswerDto extends AnswerReturnDto { @IsOptional() @IsEnum(Fault) fault?: Fault; }
export class SupportDecisionDto extends AnswerReturnDto { @IsOptional() @IsEnum(Fault) fault?: Fault; }
export class AgreeDto { @IsBoolean() agree: boolean; @IsOptional() @Text(1000) text?: string; }
export class ReceivedDto { @IsBoolean() canBeSold: boolean; }
export class ReplacementDto { @IsOptional() @Text(60) trackingNumber?: string; }
export class ReturnFilterDto extends PageDto { @IsOptional() @IsEnum(ReturnStatus) status?: ReturnStatus; }
export class StaffReturnFilterDto extends ReturnFilterDto {
  /** Only the ones that wait for a decision of support. */
  @IsOptional() @FormBoolean() @IsBoolean() waiting?: boolean;
  /** A return or parcel number. */
  @IsOptional() @Trim() @IsString() @MaxLength(30) q?: string;
}
export class ClaimFilterDto extends PageDto { @IsOptional() @IsEnum(ClaimStatus) status?: ClaimStatus; }
export class ClaimPaidDto { @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) amount: number; @Text(100) reference: string; }
