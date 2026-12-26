import { ArrayMaxSize, ArrayUnique, IsArray, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import type { Upload } from '../services/storage/storage.service.js';

/** One uploaded file: the key from POST /api/uploads, after the browser sent the file to its link. */
export class UploadDto { @IsUUID() fileKey: string; }
export class SentFileDto {
  @IsUUID() key: string;
  /** The name to show, for example "plan.pdf". */
  @IsOptional() @IsString() @MaxLength(255) name?: string;
}
export type SentFile = Upload & { name?: string };
/** Up to 5 uploaded files. */
export const Files = () => (target: object, key: string) => {
  IsOptional()(target, key); IsArray()(target, key); ArrayMaxSize(5)(target, key); ArrayUnique((f: SentFileDto) => f?.key)(target, key); ValidateNested({ each: true })(target, key); Type(() => SentFileDto)(target, key);
};
/** Says who uploaded the files, so nobody can use the key of another person. */
export const sentBy = (by: string, files: SentFileDto[] = []): SentFile[] => files.map((f) => ({ by, key: f.key, name: f.name }));
export const fileName = (raw?: string) => (raw ?? '').replace(/[\p{Cc}\p{Cf}/\\<>:"|?*]/gu, '_').slice(-120) || 'file';
