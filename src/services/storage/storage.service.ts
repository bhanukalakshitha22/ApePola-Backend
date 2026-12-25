import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { BlobSASPermissions, BlobServiceClient } from '@azure/storage-blob';
import { env } from '../../config/env.js';

export type Area = 'public' | 'private';
export type Upload = { buffer: Buffer; size: number };
const MB = 1024 * 1024;
const LINK_MINUTES = 5;
const types = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b: Buffer) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  { ext: 'png', mime: 'image/png', test: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'webp', mime: 'image/webp', test: (b: Buffer) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
  { ext: 'pdf', mime: 'application/pdf', test: (b: Buffer) => b.toString('latin1', 0, 5) === '%PDF-' },
];

/** Azure Blob Storage. "public" is for shop photos. "private" is for NIC copies, slips and chat files (QLT-04). */
@Injectable()
export class StorageService {
  private readonly log = new Logger(StorageService.name);
  private readonly client = BlobServiceClient.fromConnectionString(env.AZURE_STORAGE_CONNECTION_STRING);

  /** Creates both containers if they are missing. */
  async prepare() {
    await this.client.getContainerClient('public').createIfNotExists({ access: 'blob' });
    await this.client.getContainerClient('private').createIfNotExists();
  }

  /** The type is read from the file itself, because a file name can lie (QLT-05). */
  async save(area: Area, folder: string, file: Upload | undefined, allow: 'image' | 'document'): Promise<string> {
    if (!file?.size) throw new BadRequestException({ code: 'FILE_MISSING', message: 'Choose a file.' });
    const type = types.find((t) => t.test(file.buffer));
    if (!type || (allow === 'image' && type.ext === 'pdf')) throw new BadRequestException({ code: 'FILE_TYPE', message: allow === 'image' ? 'Use a JPG, PNG or WebP image.' : 'Use a JPG, PNG, WebP or PDF file.' });
    const max = type.ext === 'pdf' ? 10 : 5;
    if (file.size > max * MB) throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: `This file can be up to ${max} MB.` });
    const key = `${folder}/${randomUUID()}.${type.ext}`;
    await this.client.getContainerClient(area).getBlockBlobClient(key).uploadData(file.buffer, {
      blobHTTPHeaders: { blobContentType: type.mime, blobCacheControl: area === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store' },
    });
    return key;
  }

  publicUrl(key: string | null) {
    return key ? this.address(this.client.getContainerClient('public').getBlobClient(key).url) : null;
  }

  /** A link that stops working after a few minutes. Check the permission before calling this. */
  async privateLink(key: string) {
    const expiresOn = new Date(Date.now() + LINK_MINUTES * 60_000);
    const url = await this.client.getContainerClient('private').getBlobClient(key).generateSasUrl({ permissions: BlobSASPermissions.parse('r'), expiresOn });
    return { url: this.address(url), expiresAt: expiresOn };
  }

  /** A file that cannot be deleted is only logged, because the data is already right. */
  async remove(area: Area, key: string | null) {
    if (key) await this.client.getContainerClient(area).deleteBlob(key).catch((e) => this.log.warn(`Could not delete ${area}/${key}: ${e.message}`));
  }

  private address(url: string) {
    return env.AZURE_BLOB_PUBLIC_URL ? url.replace(this.client.url.replace(/\/$/, ''), env.AZURE_BLOB_PUBLIC_URL.replace(/\/$/, '')) : url;
  }
}
