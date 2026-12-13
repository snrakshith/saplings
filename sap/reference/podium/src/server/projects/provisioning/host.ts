import { readFileSync, statSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';
import { existingCategories } from '../../../project-provisioning.js';
import { templateSecurityGate } from './security-qualification.js';
import { configuredOwners } from './preview.js';
import { githubProvisioning, type ScmProvider } from './github.js';
import type { Qualification } from './live.js';

/** Explicit host-only activation. Disabled unless operator supplies an approved sandbox configuration. */
export function projectProvisioningHost(env: NodeJS.ProcessEnv): {
  owners: string[];
  mock: boolean;
  provider?: ScmProvider;
  qualification: Qualification;
} {
  const owners = configuredOwners(
    env.SAPLINGS_CONSOLE_PROJECT_OWNERS ? JSON.parse(env.SAPLINGS_CONSOLE_PROJECT_OWNERS) : [],
  );
  const mock = env.SAPLINGS_CONSOLE_MOCK_PROJECT_PROVISIONING === '1';
  if (env.SAPLINGS_CONSOLE_LIVE_PROJECT_PROVISIONING !== '1')
    return { owners, mock, qualification: {} };
  if (env.SAPLINGS_CONSOLE_PROJECT_SANDBOX_APPROVED !== '1')
    throw Error('Project provisioning requires explicit sandbox approval.');
  const appId = env.SAPLINGS_CONSOLE_PROJECT_GITHUB_APP_ID ?? '';
  const keyFile = env.SAPLINGS_CONSOLE_PROJECT_GITHUB_KEY_FILE;
  if (!keyFile) throw Error('Project provisioning key file is required.');
  try {
    const stat = statSync(keyFile);
    if (!stat.isFile() || stat.size > 65536 || (stat.mode & 0o077) !== 0)
      throw Error('Invalid secret file.');
    const privateKey = readFileSync(keyFile, 'utf8');
    if (createPrivateKey(privateKey).asymmetricKeyType !== 'rsa') throw Error('Invalid app key.');
    const installations = JSON.parse(
      env.SAPLINGS_CONSOLE_PROJECT_GITHUB_INSTALLATIONS ?? '{}',
    ) as Record<string, string>;
    const qualification = JSON.parse(
      env.SAPLINGS_CONSOLE_PROJECT_QUALIFICATIONS ?? '{}',
    ) as Qualification;
    if (
      !installations ||
      typeof installations !== 'object' ||
      Array.isArray(installations) ||
      Object.keys(installations).some((owner) => !owners.includes(owner)) ||
      owners.some((owner) => !Object.hasOwn(installations, owner))
    )
      throw Error('Installation mapping does not match owner allowlist.');
    if (
      !qualification ||
      typeof qualification !== 'object' ||
      Array.isArray(qualification) ||
      !Object.keys(qualification).length ||
      Object.entries(qualification).some(
        ([id, digest]) =>
          !existingCategories.some((category) => category === id) ||
          typeof digest !== 'string' ||
          !/^[a-f0-9]{64}$/.test(digest),
      )
    )
      throw Error('Template qualification required.');
    const teams = JSON.parse(env.SAPLINGS_CONSOLE_PROJECT_GITHUB_TEAMS ?? '{}') as Record<
      string,
      string
    >;
    const requiredChecks = JSON.parse(
      env.SAPLINGS_CONSOLE_PROJECT_REQUIRED_CHECKS ?? '[]',
    ) as string[];
    if (
      !teams ||
      typeof teams !== 'object' ||
      Array.isArray(teams) ||
      owners.some((owner) => typeof teams[owner] !== 'string') ||
      !Array.isArray(requiredChecks) ||
      !requiredChecks.length
    )
      throw Error('Approved team mapping and required CI checks are required.');
    const codeowners = env.SAPLINGS_CONSOLE_PROJECT_REQUIRE_CODEOWNERS;
    if (codeowners !== undefined && !['0', '1'].includes(codeowners))
      throw Error('Invalid CODEOWNERS policy.');
    const evidenceFile = env.SAPLINGS_CONSOLE_PROJECT_SECURITY_EVIDENCE_FILE;
    if (!evidenceFile) throw Error('Independent template security evidence file is required.');
    const evidenceStat = statSync(evidenceFile);
    if (
      !evidenceStat.isFile() ||
      evidenceStat.size > 256 * 1024 ||
      (evidenceStat.mode & 0o022) !== 0
    )
      throw Error('Invalid qualification evidence file.');
    const qualificationBlockers = templateSecurityGate(
      JSON.parse(readFileSync(evidenceFile, 'utf8')),
      JSON.parse(env.SAPLINGS_CONSOLE_PROJECT_SECURITY_TRUST_KEYS ?? '[]'),
      qualification,
      requiredChecks,
      codeowners === '1',
    );
    return {
      owners,
      mock,
      provider: githubProvisioning({
        appId,
        privateKey,
        installations,
        teams,
        requiredChecks,
        actionsEvidence: true,
        metadata: true,
        requireCodeowners: codeowners === '1',
        qualificationBlockers,
      }),
      qualification,
    };
  } catch {
    throw Error(
      'Invalid project provisioning host configuration; verify secret reference, owner mapping and qualification.',
    );
  }
}
