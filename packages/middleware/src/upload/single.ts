import type { Middleware } from '../core/contracts.js';
import { multipartUpload, type MultipartOptions } from './multipart.js';

/** Existing single-file helper now verifies file content and bounds the entire multipart body. */
export function uploadSingle(
  field: string,
  options: Omit<MultipartOptions, 'field' | 'maxFiles'>,
): Promise<Middleware> {
  return multipartUpload({ ...options, field, maxFiles: 1 });
}

export function uploadMultiple(
  field: string,
  options: Omit<MultipartOptions, 'field'> & { maxFiles: number },
): Promise<Middleware> {
  return multipartUpload({ ...options, field });
}
