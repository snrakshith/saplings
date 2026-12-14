// Source: packages/mcp/src/apply.ts; retain the original bounded parser only.
// SAP does not adopt the host filesystem apply functions.
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected an object');return value as Record<string,unknown>;}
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

