const SIGNATURES: { mime: string; test: (buf: Buffer) => boolean }[] = [
  {
    mime: 'image/png',
    test: (buf) =>
      buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  { mime: 'image/jpeg', test: (buf) => buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff },
  { mime: 'image/gif', test: (buf) => buf.subarray(0, 4).toString('ascii') === 'GIF8' },
  {
    mime: 'image/webp',
    test: (buf) =>
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  { mime: 'application/pdf', test: (buf) => buf.subarray(0, 4).toString('ascii') === '%PDF' },
  { mime: 'application/zip', test: (buf) => buf[0] === 0x50 && buf[1] === 0x4b },
];

const TEXT_MIMES = new Set(['text/plain', 'text/markdown', 'text/csv']);
const ZIP_MIMES = new Set([
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export const ALLOWED_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.pdf',
  '.txt',
  '.md',
  '.csv',
  '.zip',
  '.docx',
  '.xlsx',
]);

export const ALLOWED_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/zip',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

export function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index).toLowerCase() : '';
}

/** Confirms the bytes match the declared type. Text files must not contain NUL bytes. */
export function matchesSignature(mimeType: string, buffer: Buffer): boolean {
  if (TEXT_MIMES.has(mimeType)) return !buffer.subarray(0, 512).includes(0);
  if (ZIP_MIMES.has(mimeType))
    return SIGNATURES.find((item) => item.mime === 'application/zip')!.test(buffer);
  const signature = SIGNATURES.find((item) => item.mime === mimeType);
  return signature ? signature.test(buffer) : false;
}
