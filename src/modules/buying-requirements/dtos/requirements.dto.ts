import { IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../../../common/validators/index.js';
import { UNITS } from '../../b2b/enums/b2b.enums.js';
import { Frequency } from '../enums/requirements.enums.js';

const Text = (max: number) => (target: object, key: string) => { Trim()(target, key); IsString()(target, key); IsNotEmpty()(target, key); MaxLength(max)(target, key); };
export class RequirementDto {
  /** A product or a service. */
  @Text(120) item: string;
  /** A main category. */
  @IsUUID() categoryId: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001) @Max(100_000_000) quantity: number;
  @IsIn(UNITS) unit: string;
  @IsEnum(Frequency) frequency: Frequency;
  @IsInt() districtId: number;
  /** The last day, for example 2027-01-20. */
  @IsDateString({ strict: true }) @MaxLength(10) closesOn: string;
  /** For one unit. */
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0.01) @Max(10_000_000) targetPrice?: number | null;
  @IsOptional() @Text(2000) details?: string | null;
}
export class AnswerRequirementDto { @IsOptional() @Text(4000) text?: string; }
