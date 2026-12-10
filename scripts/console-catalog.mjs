import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const detail = (label, value) => ({ label, value: String(value ?? 'Not recorded') });
const list = (values) => values?.join(', ') || 'None recorded';

export function packageEvidence(manifest, record) {
  if (!record) return 'No historical record';
  if (record.version !== manifest.version) return 'Historical version mismatch';
  return 'Historical version match; current acceptance unverified';
}

/** Build only public, declared metadata. Never load runtime settings or credentials. */
export function buildConsoleCatalog(
  root,
  features,
  scanners,
  expansion = [],
  profiles = [],
  packageExpansions = [],
  crossCutting = [],
) {
  const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  const register = read('docs/readiness/core-register.json');
  const manifests = ['packages', 'packages/uikit']
    .flatMap((base) =>
      readdirSync(join(root, base), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map(({ name }) => base + '/' + name),
    )
    .flatMap((directory) => {
      try {
        return [
          {
            path: directory + '/package.json',
            ...read(directory + '/package.json'),
          },
        ];
      } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const evidence = new Map(register.packages.map((record) => [record.name, record]));
  const current = new Map(manifests.map((manifest) => [manifest.name, manifest]));
  const featureEvidence = new Map(register.features.map((record) => [record.id, record]));
  const adapters = read('packages/adapters/expansion-catalog.json');
  const scaffolds = read('templates/starter/scaffolds/manifest.json').profiles;
  const packages = manifests.map((manifest) => {
    const record = evidence.get(manifest.name);
    return {
      id: manifest.name,
      name: manifest.name,
      category: manifest.private ? 'Private workspace' : 'Package',
      status: packageEvidence(manifest, record),
      details: [
        detail('Current manifest version', manifest.version),
        detail('Export paths', list(Object.keys(manifest.exports ?? { '.': manifest.main }))),
        detail(
          'Workspace dependencies',
          list(
            Object.keys(manifest.dependencies ?? {}).filter((name) =>
              name.startsWith('@saplings/'),
            ),
          ),
        ),
        detail('Recorded version', record?.version),
        detail('Historical acceptance', record?.acceptanceStatus),
        detail('Recorded acceptance criteria', record?.acceptance),
        detail('Recorded gaps', list(record?.gapIds)),
        detail('Source', manifest.path),
      ],
    };
  });
  const orphaned = register.packages.filter((record) => !current.has(record.name));
  return {
    schemaVersion: 1,
    baselineCommit: register.baselineCommit,
    candidateSourceHash: register.candidateSourceHash,
    historicalResult: register.result,
    historicalPackageCount: register.packages.length,
    orphanedPackages: orphaned.map((record) => record.name),
    packageDocs: manifests
      .filter((manifest) => !manifest.private)
      .flatMap((manifest) => {
        const path = manifest.path.replace(/package\.json$/, 'README.md');
        try {
          const content = readFileSync(join(root, path), 'utf8');
          return [
            {
              name: manifest.name,
              path,
              version: manifest.version,
              content: content.slice(0, 24000),
              truncated: content.length > 24000,
            },
          ];
        } catch (error) {
          if (error.code === 'ENOENT') return [];
          throw error;
        }
      }),
    adapterSetups: adapters.flatMap((adapter) => {
      const owner = current.get(adapter.package);
      if (!adapter.setup || !owner || !Object.hasOwn(owner.exports ?? {}, adapter.entry)) return [];
      return [
        {
          id: adapter.id,
          package: owner.name,
          entry: adapter.entry,
          version: owner.version,
          ...adapter.setup,
        },
      ];
    }),
    groups: [
      { id: 'packages', title: 'Packages', entries: packages },
      {
        id: 'saas-expansion',
        title: 'SaaS expansion (proposed)',
        entries: expansion.map((candidate) => ({
          id: candidate.id,
          name: candidate.id,
          category: candidate.priority + ' · ' + candidate.disposition,
          status: 'Proposed; implementation and qualification unverified',
          details: [
            detail('Existing owners', list(candidate.owners)),
            detail('Related feature IDs', list(candidate.featureIds)),
            detail('Dependencies', list(candidate.dependencies)),
            detail('Acceptance', candidate.acceptance),
          ],
        })),
      },
      {
        id: 'saas-package-expansions',
        title: 'Existing package expansion (proposed)',
        entries: packageExpansions.map((item) => ({
          id: item.owner,
          name: item.owner,
          category: item.priority,
          status: 'Proposed; implementation unverified',
          details: [detail('Scope', item.scope)],
        })),
      },
      {
        id: 'saas-cross-cutting',
        title: 'Cross-cutting capabilities (proposed)',
        entries: crossCutting.map((item) => ({
          id: item.id,
          name: item.id,
          category: item.priority,
          status: 'Proposed; implementation unverified',
          details: [detail('Coordinating candidate', item.candidate)],
        })),
      },
      {
        id: 'saas-expansion-profiles',
        title: 'SaaS application plans (proposed)',
        entries: profiles.map((plan) => ({
          id: plan.profile,
          name: plan.profile,
          category: 'Dependency-ordered planning profile',
          status: 'Preview only; not a runnable scaffold',
          details: [
            detail(
              'Required domains in dependency order',
              list(plan.candidates.map(({ id }) => id)),
            ),
            detail('Limitations', list(plan.notes)),
          ],
        })),
      },
      {
        id: 'features',
        title: 'SDK capabilities',
        entries: features.map((feature) => {
          const record = featureEvidence.get(feature.id);
          return {
            id: feature.id,
            name: feature.name,
            category: feature.category,
            status: feature.status,
            details: [
              detail('Module', feature.module),
              detail('Delivery', feature.delivery),
              detail('Operations', feature.operations),
              detail('Provider contract', feature.providerPath || 'None recorded'),
              detail('Limitations', feature.limitations),
              detail('Historical acceptance', record?.evidenceStatus),
              detail('Historical acceptance criteria', record?.acceptance),
            ],
          };
        }),
      },
      {
        id: 'adapters',
        title: 'Adapter Hub',
        entries: adapters.map((adapter) => {
          const owner = current.get(adapter.package);
          const exported = Boolean(
            owner && adapter.entry && Object.hasOwn(owner.exports ?? {}, adapter.entry),
          );
          return {
            id: adapter.id,
            name: adapter.id,
            category: adapter.category,
            status:
              adapter.status +
              (adapter.liveVerified === true ? ' · live verified (catalog)' : ' · live unverified'),
            details: [
              detail('Scope', adapter.scope),
              detail('Package', adapter.package),
              detail('Export path', adapter.entry),
              detail('Declared export exists', exported ? 'Yes' : 'No'),
              detail('Setup symbol', adapter.setup?.symbol),
              detail('Setup kind', adapter.setup?.kind),
              detail('Host dependencies', list(adapter.setup?.hostDependencies)),
              detail('Required binding names (not values)', list(adapter.setup?.requiredBindings)),
            ],
          };
        }),
      },
      {
        id: 'scanners',
        title: 'Security scanners',
        entries: scanners.map((scanner) => ({
          id: scanner.id,
          name: scanner.name,
          category: scanner.category,
          status: scanner.status,
          details: [
            detail('Delivery', scanner.delivery),
            detail('Execution', scanner.execution),
            detail('Limitations', scanner.limitations),
          ],
        })),
      },
      {
        id: 'scaffolds',
        title: 'Starter / MCP profiles',
        entries: scaffolds.map((profile) => ({
          id: profile.id,
          name: profile.id,
          category: 'Scaffold',
          status: 'Declared profile',
          details: [
            detail('Description', profile.description),
            detail('Packages', list(profile.packages)),
            detail('Source profiles', list(profile.sources)),
            detail('Files', list(profile.files)),
          ],
        })),
      },
      {
        id: 'readiness',
        title: 'Readiness evidence',
        entries: [
          ...register.gates.map((gate) => ({
            id: gate.id,
            name: gate.id,
            category: 'Historical release gate',
            status: gate.officialStatus,
            details: [
              detail('Reason', gate.reason),
              detail('Scope review', gate.scopeReview),
              detail('Local evidence', gate.localEvidence),
            ],
          })),
          ...register.backlog.map((gap) => ({
            id: gap.id,
            name: gap.id,
            category: 'Historical gap · ' + gap.priority,
            status: gap.status,
            details: [
              detail('Owner', gap.ownerRole),
              detail('Finding', gap.finding),
              detail('Remediation', gap.remediation),
              detail('Acceptance', gap.acceptance),
              detail('Source', gap.source),
            ],
          })),
        ],
      },
    ],
  };
}
