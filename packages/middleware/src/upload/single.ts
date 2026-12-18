import type { Middleware } from '../core/contracts.js';
import { HttpError } from '../core/errors.js';

/** Optional Multer multipart parser; use bounded memory, then validate MIME by content before storage. */
export async function uploadSingle(
  field: string,
  options: { maxBytes: number; allowedMimeTypes: string[] },
): Promise<Middleware> {
  if (
    !/^[\w-]{1,64}$/.test(field) ||
    !Number.isSafeInteger(options.maxBytes) ||
    options.maxBytes < 1 ||
    options.maxBytes > 20 * 1024 * 1024 ||
    !options.allowedMimeTypes.length
  )
    throw Error('Invalid upload options');
  const name = 'multer';
  const { default: multer } = await import(name);
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: options.maxBytes, files: 1, fields: 16, fieldSize: 4096, parts: 17 },
    fileFilter: (
      _req: unknown,
      file: { mimetype: string },
      cb: (e: Error | null, ok?: boolean) => void,
    ) =>
      options.allowedMimeTypes.includes(file.mimetype)
        ? cb(null, true)
        : cb(new HttpError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported file type', 415)),
  }).single(field);
}
