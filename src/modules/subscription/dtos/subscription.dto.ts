import { IsNumber, Max, Min } from 'class-validator';
export class PlanPriceDto { @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(1_000_000) monthlyPrice: number; }
