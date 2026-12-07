// Generates incomplete policy and empty evidence bundle only; never signs or claims acceptance.
import { definitions } from './policy.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
export function prepare(repository, commit, campaign) {
  if (
    typeof repository !== 'string' ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ||
    typeof commit !== 'string' ||
    !/^[a-f0-9]{40}$/.test(commit) ||
    typeof campaign !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(campaign)
  )
    throw Error('Invalid campaign identity');
  const tasks = Object.fromEntries(
    Object.entries(definitions).map(([task, sources]) => {
      const expected = Object.fromEntries(
        [
          ...new Set(
            Object.values(sources)
              .flatMap(Object.values)
              .filter((v) => /^[\$<>]/.test(v))
              .map((v) => v.slice(1)),
          ),
        ].map((k) => [k, null]),
      );
      return [
        task,
        {
          scope: {
            repository,
            commit,
            environment: ['IDP-05-054', 'IDP-09-051'].includes(task) ? 'production' : 'staging',
            environmentId: null,
            project: null,
            tenant: null,
            campaign,
          },
          expected,
          sources: Object.fromEntries(Object.keys(sources).map((s) => [s, null])),
          reviewer: null,
        },
      ];
    }),
  );
  return {
    policy: {
      schema: 'saplings-batch37-policy-v1',
      repository,
      commit,
      campaign,
      maxAgeMs: 3600000,
      tasks,
    },
    bundle: { schema: 'saplings-batch37-bundle-v1', cases: [] },
  };
}
if (
  process.argv[1] &&
  (import.meta.url === pathToFileURL(resolve(process.argv[1])).href ||
    new URL('../../../ops/production-evidence/prepare.mjs', import.meta.url).href ===
      pathToFileURL(resolve(process.argv[1])).href)
) {
  const [kind, repository, commit, campaign] = process.argv.slice(2);
  try {
    if (process.argv.length !== 6 || !['policy', 'bundle'].includes(kind))
      throw Error('Invalid arguments');
    console.log(JSON.stringify(prepare(repository, commit, campaign)[kind], null, 2));
  } catch {
    console.error('Usage: node prepare.mjs policy|bundle OWNER/REPO COMMIT CAMPAIGN');
    process.exitCode = 1;
  }
}
