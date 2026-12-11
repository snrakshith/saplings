import { readdir, rm } from 'node:fs/promises';

await rm(new URL('../dist/', import.meta.url), { recursive: true, force: true });
// Remove stale output from the former independent builds, if present.
for (const entry of await readdir(new URL('../packages/', import.meta.url), { withFileTypes: true })) {
  if (entry.isDirectory()) {
    await rm(new URL(`../packages/${entry.name}/dist/`, import.meta.url), { recursive: true, force: true });
  }
}
