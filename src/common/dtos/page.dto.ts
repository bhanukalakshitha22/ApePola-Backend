import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, MaxLength, Min } from 'class-validator';
import { Trim } from '../validators/index.js';

export class PageDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(10_000)
  page: number = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100)
  size: number = 20;
}
export class ReasonDto {
  /** Shown to the person, so write it clearly. */
  @Trim() @IsString() @IsNotEmpty() @MaxLength(500)
  reason: string;
}
export const paged = <T>(items: T[], total: number, p: PageDto) => ({ items, total, page: p.page, size: p.size });
