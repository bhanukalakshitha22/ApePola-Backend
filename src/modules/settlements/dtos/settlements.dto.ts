import { IsDateString, IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { PageDto } from '../../../common/dtos/page.dto.js';
import { MIN_PAYOUT } from '../validators/settlement-rules.js';

export class PayoutDto { @IsNumber({ maxDecimalPlaces: 2 }) @Min(MIN_PAYOUT, { message: 'The smallest payout is Rs. 1,000.' }) @Max(100_000_000) amount: number; }
export class PayoutFilterDto extends PageDto { @IsOptional() @IsIn(['requested', 'processing', 'paid', 'rejected']) status?: 'requested' | 'processing' | 'paid' | 'rejected'; }
/** Days in Sri Lanka, for example 2026-12-01. "to" is included. */
export class StatementDto extends PageDto {
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
}
