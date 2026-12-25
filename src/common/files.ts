export type SentFile = { buffer: Buffer; size: number; originalname: string };
/** Browsers send the name as UTF-8, but the upload tool reads it as Latin letters. */
export const fileName = (raw: string) => Buffer.from(raw, 'latin1').toString('utf8').replace(/[\p{Cc}\p{Cf}/\\<>:"|?*]/gu, '_').slice(-120) || 'file';
