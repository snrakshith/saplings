import { parseDocument } from 'yaml';
import type { GeneratedFile } from '@saplings/mcp';

export const policyVersion = 'existing-template-policy-v1';
export type SourceQualification = { version: string; workflowCount: number; blockers: string[] };
const tokenPattern =
  /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/;
const record = (v: unknown): Record<string, unknown> | undefined =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;

/** Match GitHub's documented precedence; never synthesize or edit ownership files. */
export function codeownerBlockers(files: GeneratedFile[], required: boolean): string[] {
  if (!required) return [];
  const file = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS']
    .map((path) => files.find((f) => f.path === path))
    .find(Boolean);
  if (!file) return ['Required CODEOWNERS file is missing.'];
  if (Buffer.byteLength(file.content) >= 3 * 1024 * 1024)
    return ['Required CODEOWNERS exceeds supported size.'];
  if (
    !file.content
      .split(/\r?\n/)
      .some((line) => !line.trim().startsWith('#') && /^\S+\s+\S+/.test(line.trim()))
  )
    return ['Required CODEOWNERS has no ownership entries.'];
  return [];
}

/** Conservative release preflight; not a replacement for the existing full security scanner. */
export function qualifyExistingSource(files: GeneratedFile[]): SourceQualification {
  const blockers = new Set<string>();
  let workflowCount = 0;
  for (const file of files) {
    // Report only path/category, never matched source or credential text.
    if (tokenPattern.test(file.content)) blockers.add('Possible embedded credential: ' + file.path);
    if (
      /(^|\/)(?:\.env(?:\..+)?|id_rsa|id_ed25519|credentials\.json)$/i.test(file.path) &&
      !/\.env\.(?:example|sample|template)$/i.test(file.path)
    )
      blockers.add('Disallowed credential file: ' + file.path);
    if (!/^\.github\/workflows\/[^/]+\.ya?ml$/.test(file.path)) continue;
    workflowCount++;
    try {
      const doc = parseDocument(file.content, { uniqueKeys: true });
      if (doc.errors.length) throw Error('Invalid YAML');
      const workflow = record(doc.toJS({ maxAliasCount: 0 }));
      const jobs = record(workflow?.jobs);
      if (!workflow || !jobs || !Object.keys(jobs).length) throw Error('Missing jobs');
      if (workflow.permissions === undefined)
        blockers.add('Missing explicit workflow permissions: ' + file.path);
      if (workflow.permissions === 'write-all')
        blockers.add('Overbroad workflow permissions: ' + file.path);
      for (const job of Object.values(jobs)) {
        const j = record(job);
        if (!j) throw Error('Invalid job');
        if (j.permissions === 'write-all') blockers.add('Overbroad job permissions: ' + file.path);
        const uses = [
          j.uses,
          ...(Array.isArray(j.steps) ? j.steps.map((step) => record(step)?.uses) : []),
        ];
        for (const use of uses) {
          if (typeof use !== 'string' || use.startsWith('./')) continue;
          if (use.startsWith('docker://')) {
            if (!/@sha256:[a-f0-9]{64}$/i.test(use))
              blockers.add('Unpinned container action: ' + file.path);
            continue;
          }
          if (!/@[a-f0-9]{40}$/i.test(use)) blockers.add('Unpinned external action: ' + file.path);
        }
      }
    } catch {
      blockers.add('Invalid workflow YAML: ' + file.path);
    }
  }
  if (!workflowCount) blockers.add('No existing CI workflow emitted.');
  if (!files.some((f) => f.path === 'package.json')) blockers.add('Missing root package manifest.');
  return { version: policyVersion, workflowCount, blockers: [...blockers].sort() };
}
