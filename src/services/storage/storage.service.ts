import { randomUUID } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { BlobSASPermissions, BlobServiceClient, type BlockBlobClient } from '@azure/storage-blob';
import { env } from '../../config/env.js';

export type Area = 'public' | 'private';
/** A file that is waiting in "uploads": who sent it, and its key. */
export type Upload = { by: string; key: string };
const MB = 1024 * 1024;
const LINK_MINUTES = 5;
const UPLOAD_MINUTES = 15;
const types = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b: Buffer) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) },
  { ext: 'png', mime: 'image/png', test: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'webp', mime: 'image/webp', test: (b: Buffer) => b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' },
  { ext: 'pdf', mime: 'application/pdf', test: (b: Buffer) => b.toString('latin1', 0, 5) === '%PDF-' },
];

/**
 * Azure Blob Storage. "public" is for shop photos. "private" is for NIC copies, slips and chat files (QLT-04).
 * Browsers can write only to "uploads". A file leaves it only after a check, as a copy that no upload link can reach.
 */
@Injectable()
export class StorageService {
  private readonly log = new Logger(StorageService.name);
  private readonly client = BlobServiceClient.fromConnectionString(env.AZURE_STORAGE_CONNECTION_STRING);

  /** Creates the containers if they are missing. */
  async prepare() {
    await this.client.getContainerClient('public').createIfNotExists({ access: 'blob' });
    await this.client.getContainerClient('private').createIfNotExists();
    await this.client.getContainerClient('uploads').createIfNotExists();
    // Only the local copy of Azure. In the real account, you choose which websites may upload.
    if (this.client.accountName === 'devstoreaccount1') await this.client.setProperties({ cors: [{ allowedOrigins: '*', allowedMethods: 'PUT', allowedHeaders: '*', exposedHeaders: '', maxAgeInSeconds: 3600 }] });
  }

  /** A link that can create one file, and never read, change or delete one. The folder is the user, so a key works only for its owner. */
  async uploadLink(userId: string) {
    const key = randomUUID();
    const expiresOn = new Date(Date.now() + UPLOAD_MINUTES * 60_000);
    const url = await this.waiting({ by: userId, key }).generateSasUrl({ permissions: BlobSASPermissions.parse('c'), expiresOn });
    return { key, url: this.address(url), headers: { 'x-ms-blob-type': 'BlockBlob' }, expiresAt: expiresOn };
  }

  async save(area: Area, folder: string, file: Upload | undefined, allow: 'image' | 'document') { return (await this.take(area, folder, file, allow)).key; }

  /** Checks an upload and copies it to its own place. Azure makes the copy, so the file never comes here. */
  async take(area: Area, folder: string, file: Upload | undefined, allow: 'image' | 'document'): Promise<{ key: string; size: number }> {
    if (!file) throw new BadRequestException({ code: 'FILE_MISSING', message: 'Choose a file.' });
    const from = this.waiting(file);
    const { contentLength: size = 0, etag } = await from.getProperties().catch((e) => {
      if (e.statusCode === 404) throw new BadRequestException({ code: 'UPLOAD_NOT_FOUND', message: 'We cannot find this file. Please upload it again.' });
      throw e;
    });
    // The type is read from the start of the file itself, because a file name can lie (QLT-05).
    const start = size ? await from.downloadToBuffer(0, Math.min(size, 12), { conditions: { ifMatch: etag } }) : Buffer.alloc(0);
    const type = types.find((t) => t.test(start));
    if (!type || (allow === 'image' && type.ext === 'pdf')) throw await this.refuse(from, 'FILE_TYPE', allow === 'image' ? 'Use a JPG, PNG or WebP image.' : 'Use a JPG, PNG, WebP or PDF file.');
    const max = type.ext === 'pdf' ? 10 : 5;
    if (size > max * MB) throw await this.refuse(from, 'FILE_TOO_LARGE', `This file can be up to ${max} MB.`);

    const key = `${folder}/${randomUUID()}.${type.ext}`;
    const to = this.client.getContainerClient(area).getBlockBlobClient(key);
    const source = await from.generateSasUrl({ permissions: BlobSASPermissions.parse('r'), expiresOn: new Date(Date.now() + LINK_MINUTES * 60_000) });
    try {
      // "ifMatch": exactly the file that was checked.
      await to.syncCopyFromURL(source, { sourceConditions: { ifMatch: etag } });
      await to.setHTTPHeaders({ blobContentType: type.mime, blobCacheControl: area === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store' });
    } catch (e) {
      await to.deleteIfExists().catch(() => null);
      throw e;
    }
    return { key, size };
  }

  async removeOldUploads(before: Date) {
    const uploads = this.client.getContainerClient('uploads');
    for await (const b of uploads.listBlobsFlat()) if (b.properties.lastModified < before) await uploads.getBlobClient(b.name).deleteIfExists();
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

  private waiting({ by, key }: Upload) { return this.client.getContainerClient('uploads').getBlockBlobClient(`${by}/${key}`); }
  private async refuse(file: BlockBlobClient, code: string, message: string) {
    await file.deleteIfExists().catch((e) => this.log.warn(`Could not delete a refused upload: ${e.message}`));
    return new BadRequestException({ code, message });
  }
  private address(url: string) {
    return env.AZURE_BLOB_PUBLIC_URL ? url.replace(this.client.url.replace(/\/$/, ''), env.AZURE_BLOB_PUBLIC_URL.replace(/\/$/, '')) : url;
  }
}
