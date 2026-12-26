import { IsInt, Max, Min } from 'class-validator';

export class UploadLinksDto {
  /** How many files you want to send. Each one gets its own link. */
  @IsInt() @Min(1) @Max(5) count: number = 1;
}
