import { IsDateString, IsOptional } from 'class-validator';

/** Days in Sri Lanka, for example 2026-12-01. Without them: the last 30 days. */
export class PeriodDto {
  @IsOptional() @IsDateString({ strict: true }) from?: string;
  @IsOptional() @IsDateString({ strict: true }) to?: string;
}
