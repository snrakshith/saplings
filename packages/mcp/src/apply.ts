import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { object } from './validation/index.js';

const maxBytes = 1024 * 1024;
const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;

export function parseGenerationFiles(value: unknown) {
  const plan = object(value);
  if (!Array.isArray(plan.files) || plan.files.length < 1 || plan.files.length > 256)
    throw new Error('Invalid generated file count');
  const seen = new Set<string>();
  let total = 0;
  const files = plan.files.map((value) => {
    const file = object(value);
    const { path, content } = file;
    if (typeof path !== 'string' || path.length > 240 || typeof content !== 'string')
      throw new Error('Invalid generated file');
    const segments = path.split('/');
    if (
      segments.some(
        (part) =>
          !/^[A-Za-z0-9_.-]{1,100}$/.test(part) ||
          part === '.' ||
          part === '..' ||
          part.toLowerCase() === '.git' ||
          part.endsWith('.') ||
          reserved.test(part),
      )
    )
      throw new Error('Unsafe generated path');
    const normalized = path.toLowerCase();
    if (seen.has(normalized)) throw new Error('Duplicate generated path');
    seen.add(normalized);
    total += Buffer.byteLength(content);
    if (total > maxBytes) throw new Error('Generated output exceeds limit');
    return { path, content };
  });
  for (const path of seen) {
    const parts = path.split('/');
    for (let index = 1; index < parts.length; index++)
      if (seen.has(parts.slice(0, index).join('/'))) throw new Error('Conflicting generated paths');
  }
  return files;
}

/** Explicit host-side action. Creates a new directory; never merges into an existing project. */
export async function applyGenerationPlan(value: unknown, destination: string) {
  const files = parseGenerationFiles(value);
  const directory = resolve(destination);
  const parent = await fs.realpath(dirname(directory));
  if (parent !== dirname(directory)) throw new Error('Use a canonical destination parent');
  await fs.mkdir(directory, { mode: 0o700 });
  for (const file of files) {
    const target = join(directory, file.path);
    await fs.mkdir(dirname(target), { recursive: true, mode: 0o700 });
    await fs.writeFile(target, file.content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  }
  return { directory, files: files.map((file) => file.path) };
}

export async function applyPlanFile(path: string, destination: string) {
  const handle = await fs.open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes * 2) throw new Error('Invalid plan file size');
    const buffer = Buffer.alloc(maxBytes * 2 + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > maxBytes * 2) throw new Error('Plan file exceeds limit');
    return await applyGenerationPlan(
      JSON.parse(buffer.subarray(0, offset).toString('utf8')),
      destination,
    );
  } finally {
    await handle.close();
  }
}
