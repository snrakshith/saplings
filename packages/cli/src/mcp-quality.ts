import { readdir, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import { runBundle } from '@saplings/frontend-quality/register';

export async function createBundleQualityCheck(root: string, budgetKb: number) {
  if (!Number.isFinite(budgetKb) || budgetKb < 1 || budgetKb > 10240)
    throw new Error('Invalid bundle budget');
  const directory = await realpath(root);
  if (!(await stat(directory)).isDirectory()) throw new Error('Choose a build directory');
  const within = (path: string) => {
    const rel = relative(directory, path);
    return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
  };
  return async () => {
    let count = 0;
    let bytes = 0;
    const pending = [directory];
    while (pending.length) {
      const current = pending.pop()!;
      for (const item of await readdir(current, { withFileTypes: true })) {
        if (++count > 2000) throw new Error('Bundle entry limit exceeded');
        const path = join(current, item.name);
        if (item.isSymbolicLink() || !within(await realpath(path)))
          throw new Error('Bundle contains unsafe path');
        if (item.isDirectory()) pending.push(path);
        else if (item.isFile()) {
          bytes += (await stat(path)).size;
          if (bytes > 64 * 1024 * 1024) throw new Error('Bundle size limit exceeded');
        } else throw new Error('Unsupported bundle entry');
      }
    }
    const result = await runBundle({
      config: {
        name: 'mcp-bundle',
        environment: 'local',
        frontend: {
          baseUrl: 'http://127.0.0.1',
          routes: ['/'],
          bundle: { directory, maxTotalGzipKb: budgetKb },
        },
      },
      outputDir: directory,
      updateBaselines: false,
      allowDestructive: false,
      dryRun: false,
      verbose: false,
    });
    return { suite: result.suite, status: result.status, metrics: result.metrics };
  };
}
