import { createHash } from 'node:crypto';
import { parseGenerationFiles } from './generation-files.ts';

const manifestName = 'saplings-source-manifest.json';
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');

function tarEntry(path: string, content: string) {
  const header = Buffer.alloc(512);
  const data = Buffer.from(content, 'utf8');
  let name = path;
  let prefix = '';
  if (name.length > 100) {
    const split = path.lastIndexOf('/');
    if (split < 1 || split > 155 || path.length - split - 1 > 100)
      throw Error('Archive path exceeds USTAR limits');
    prefix = path.slice(0, split);
    name = path.slice(split + 1);
  }
  header.write(name, 0, 100, 'ascii');
  header.write('0000600\0', 100, 8, 'ascii');
  header.write('0000000\0', 108, 8, 'ascii');
  header.write('0000000\0', 116, 8, 'ascii');
  header.write(data.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
  header.write('00000000000\0', 136, 12, 'ascii');
  header.fill(32, 148, 156);
  header.write('0', 156, 1, 'ascii');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  header.write(prefix, 345, 155, 'ascii');
  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
  return [header, data, Buffer.alloc((512 - (data.length % 512)) % 512)];
}

/** Deterministic, bounded source archive of validated regular files; no shell or filesystem writes. */
export function createSourceArchive(plan: unknown) {
  const files = parseGenerationFiles(plan);
  if (
    files.some(
      ({ path }) =>
        path.toLowerCase() === manifestName || path.toLowerCase().startsWith(manifestName + '/'),
    )
  )
    throw Error('Reserved archive manifest path');
  const manifest = {
    schema: 'saplings-source-archive-v1',
    planSha256: sha(JSON.stringify(plan)),
    files: files.map(({ path, content }) => ({ path, sha256: sha(content) })),
  };
  const archive = Buffer.concat([
    ...files.flatMap(({ path, content }) => tarEntry(path, content)),
    ...tarEntry(manifestName, JSON.stringify(manifest, null, 2) + '\n'),
    Buffer.alloc(1024),
  ]);
  return { archive, sha256: sha(archive), manifest };
}
