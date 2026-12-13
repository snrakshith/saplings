import { readFile, stat } from 'node:fs/promises';
import { preflightOnboardingManifest } from './onboarding-manifest.js';
import { required } from './settings.js';

try {
  const path = required('SAPLINGS_ONBOARDING_MANIFEST');
  if ((await stat(path)).size > 2_000_000) throw Error('Manifest exceeds size limit.');
  const bytes = await readFile(path);
  if (bytes.byteLength > 2_000_000) throw Error('Manifest exceeds size limit.');
  const plan = preflightOnboardingManifest(JSON.parse(bytes.toString('utf8')), {
    projectId: required('SAPLINGS_ONBOARDING_PROJECT'),
    tenantId: required('SAPLINGS_ONBOARDING_TENANT'),
    environment: required('SAPLINGS_ONBOARDING_ENVIRONMENT'),
    approvedDigest: required('SAPLINGS_ONBOARDING_APPROVED_DIGEST'),
  });
  console.log(JSON.stringify(plan));
} catch {
  console.error(
    'Onboarding preflight rejected the manifest. Check trusted approval, target scope and revision integrity.',
  );
  process.exitCode = 1;
}
