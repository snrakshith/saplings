import { z } from '@saplings/uikit/validations';
import { policyVersion } from './qualification.js';
import { createHash } from 'node:crypto';
import {
  createSourceArchive,
  categoryApplication,
  categoryTemplates,
  createCatalog,
  loadSnapshot,
  parseGenerationFiles,
  type GeneratedFile,
  type PackageSnapshot,
} from '@saplings/mcp';
import {
  existingCategories,
  type CategoryId,
  type Foundation,
  type ProvisioningInput,
  type TemplateChoice,
} from '../../../project-provisioning.js';
import { InputError, record } from '../../input.js';

export const hash = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex');
export const expectedFoundation = (id: CategoryId): Foundation =>
  id === 'mobile-saas' ? 'local' : 'starter';
const ownerPattern = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
const repoPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/;

export function configuredOwners(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 32 ||
    value.some((owner) => typeof owner !== 'string' || !ownerPattern.test(owner))
  )
    throw Error('Invalid project provisioning owner allowlist.');
  return [...new Set((value as string[]).map((owner) => owner.toLowerCase()))].sort();
}

const requestSchema = z
  .object({
    id: z.string().trim().min(1).max(40),
    name: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[^\x00-\x1f\x7f]+$/),
    description: z
      .string()
      .trim()
      .max(500)
      .regex(/^[^\x00-\x1f\x7f]*$/)
      .optional(),
    category: z.enum(existingCategories),
    foundation: z.enum(['starter', 'local'] as const),
    owner: z.string().max(39),
    repository: z.string().max(100),
    visibility: z.literal('private'),
  })
  .strict();

export function validateInput(value: unknown, owners: readonly string[]): ProvisioningInput {
  const parsed = requestSchema.safeParse(value);
  if (!parsed.success) throw new InputError('Invalid project provisioning fields.');
  const input = parsed.data;
  const project = record(input);
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(project.id))
    throw new InputError('Use a lowercase application slug beginning with a letter.');
  if (!existingCategories.some((id) => id === input.category))
    throw new InputError('Only existing application category templates are supported.');
  const category = input.category as CategoryId;
  if (input.foundation !== expectedFoundation(category))
    throw new InputError('Only the existing default foundation is supported.');
  if (
    typeof input.owner !== 'string' ||
    !ownerPattern.test(input.owner) ||
    !owners.includes(input.owner.toLowerCase())
  )
    throw new InputError('Repository owner is not authorized.', 403);
  if (
    typeof input.repository !== 'string' ||
    !repoPattern.test(input.repository) ||
    input.repository.endsWith('.') ||
    input.repository.toLowerCase().endsWith('.git')
  )
    throw new InputError('Invalid repository name.');
  if (input.visibility !== 'private')
    throw new InputError('Only private repository plans are supported.');
  return {
    ...project,
    category,
    foundation: expectedFoundation(category),
    owner: input.owner.toLowerCase(),
    repository: input.repository.toLowerCase(),
    visibility: 'private',
    ...(input.description ? { description: input.description } : {}),
  };
}

export function existingTemplateChoices(snapshot: PackageSnapshot): TemplateChoice[] {
  const catalog = createCatalog(snapshot);
  const categories = categoryTemplates(catalog);
  return existingCategories.map((id) => {
    const category = categories.find((item) => item.id === id);
    const foundation = expectedFoundation(id);
    return {
      id,
      scope: category?.scope ?? 'Existing application template unavailable.',
      remaining: category?.remaining ?? 'Required assets are unavailable.',
      foundation,
      available: Boolean(category?.foundations.some((item) => item === foundation)),
    };
  });
}

export function canonicalFiles(files: unknown): GeneratedFile[] {
  // Existing MCP validator enforces file count, byte limit, traversal, Git paths,
  // case collisions and conflicting paths. Do not execute the generation plan.
  if (
    Array.isArray(files) &&
    files.some(
      (file) =>
        !file ||
        typeof file !== 'object' ||
        Object.keys(file).some((key) => !['path', 'content'].includes(key)),
    )
  )
    throw new InputError('Only regular generated text files are supported.');
  return parseGenerationFiles({ files }).sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
}

export function sourceManifest(files: GeneratedFile[]) {
  return files.map(({ path, content }) => ({
    path,
    sha256: hash(content),
    bytes: Buffer.byteLength(content),
  }));
}

export function planDigest(
  input: ProvisioningInput,
  snapshotDigest: string,
  sourceCommit: string | null,
  files: GeneratedFile[],
) {
  return hash(
    JSON.stringify({
      schema: 2,
      policyVersion,
      input,
      snapshotDigest,
      sourceCommit,
      manifest: sourceManifest(files),
    }),
  );
}

/** Reuse MCP archive and package catalog. All review metadata derives from the exact pinned source. */
export function sourceProvenance(
  input: ProvisioningInput,
  snapshot: PackageSnapshot,
  files: GeneratedFile[],
) {
  const known = new Map(snapshot.packages.map((p) => [p.name, p.version]));
  const dependencies = new Map<string, string>();
  const blockers: string[] = [];
  for (const file of files.filter((f) => /(^|\/)package\.json$/.test(f.path))) {
    try {
      const pkg = JSON.parse(file.content);
      for (const section of [
        'dependencies',
        'devDependencies',
        'optionalDependencies',
        'peerDependencies',
      ]) {
        for (const [name, version] of Object.entries(pkg[section] ?? {})) {
          if (!name.startsWith('@saplings/')) continue;
          const expected = known.get(name);
          if (!expected || version !== expected)
            blockers.push(
              'Unpinned or unavailable Saplings dependency: ' + name + ' in ' + file.path,
            );
          else dependencies.set(name, expected);
        }
      }
    } catch {
      blockers.push('Invalid package manifest: ' + file.path);
    }
  }
  const archive = createSourceArchive({ files });
  return {
    provenance: {
      assetDigest: hash(JSON.stringify(snapshot.templates ?? {})),
      packages: [...dependencies]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, version]) => ({ name, version })),
      archiveSha256: archive.sha256,
      fileMode: '100644' as const,
      substitutions: { applicationName: input.id, foundation: input.foundation },
    },
    blockers: [...new Set(blockers)].sort(),
  };
}

export function createTemplateSource(input: ProvisioningInput, snapshot = loadSnapshot()) {
  const choice = existingTemplateChoices(snapshot).find((item) => item.id === input.category);
  if (!choice?.available)
    throw new InputError('Required existing template assets are unavailable.', 409);
  try {
    const generated = categoryApplication(
      createCatalog(snapshot),
      input.id,
      input.category,
      input.foundation,
    );
    const files = canonicalFiles(generated.files);
    const snapshotDigest = hash(JSON.stringify(snapshot));
    const sourceCommit =
      typeof snapshot.sourceCommit === 'string' && /^[a-f0-9]{40}$/.test(snapshot.sourceCommit)
        ? snapshot.sourceCommit
        : null;
    return {
      files,
      snapshotDigest,
      sourceCommit,
      digest: planDigest(input, snapshotDigest, sourceCommit, files),
      ...sourceProvenance(input, snapshot, files),
    };
  } catch {
    // Generator exceptions may include internal paths. Only expose a safe reason.
    throw new InputError(
      'Existing template output cannot be materialized within the reviewed source limits.',
      409,
    );
  }
}
