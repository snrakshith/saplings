import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { applyGenerationPlan, parseGenerationFiles } from './apply.js';
import { createConsoleToolRunner } from './console-tools.js';
import { identifier, object } from './validation/index.js';
import type { GenerationPlan } from './types.js';

/** Canonical generation only: the caller cannot supply arbitrary files, paths or commands. */
export function createReviewedScaffoldInstaller(
  root: string,
  run: ReturnType<typeof createConsoleToolRunner> = createConsoleToolRunner(),
) {
  if (!isAbsolute(root) || resolve(root) !== root)
    throw Error('Use a canonical absolute scaffold root');

  async function review(tool: unknown, input: unknown) {
    if (tool !== 'create_application' && tool !== 'create_category_application')
      throw Error('Only canonical application generation is allowed');
    const args = object(input);
    const name = identifier(args);
    const plan = (await run(tool, args)) as GenerationPlan;
    // Never offer a digest for a plan that cannot safely be installed.
    parseGenerationFiles(plan);
    const digest = createHash('sha256').update(JSON.stringify(plan)).digest('hex');
    return { name, digest, plan };
  }

  async function apply(tool: unknown, input: unknown, digest: unknown, confirmation: unknown) {
    const reviewed = await review(tool, input);
    if (typeof digest !== 'string' || digest !== reviewed.digest || confirmation !== reviewed.name)
      throw Error('Generation changed or confirmation does not match');
    const real = await fs.realpath(root);
    const stat = await fs.stat(root);
    if (
      real !== root ||
      !stat.isDirectory() ||
      (process.platform !== 'win32' &&
        ((stat.mode & 0o077) !== 0 ||
          (typeof process.getuid === 'function' && stat.uid !== process.getuid())))
    )
      throw Error('Scaffold root must be a private canonical directory owned by the host');
    // applyGenerationPlan validates paths, creates a new directory and writes with exclusive flags.
    // It does not run commands, install dependencies or overwrite existing files.
    const result = await applyGenerationPlan(reviewed.plan, join(root, reviewed.name));
    return { name: reviewed.name, digest: reviewed.digest, files: result.files, executed: false };
  }

  return { review, apply };
}
