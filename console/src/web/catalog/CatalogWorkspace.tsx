import { ProvisionedProjectOverview } from '../projects/self-service/ProvisionedProjectOverview.js';
import { Batch9Workspace } from './scaffolding/Batch9Workspace.js';
import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import catalog from 'virtual:saplings-console-catalog';
import { InfrastructurePreview } from './infrastructure/InfrastructurePreview.js';
import { InfrastructureLifecycle } from './infrastructure/InfrastructureLifecycle.js';
import { ComponentPlayground } from './design/ComponentPlayground.js';
import { ToolkitExamples } from './developer/ToolkitExamples.js';
import { DeveloperPlayground } from './developer/DeveloperPlayground.js';
import { StateResourcePlayground } from './developer/StateResourcePlayground.js';
import { AdapterSetup } from './adapters/AdapterSetup.js';
import { AdapterGovernanceWorkspace } from './adapters/AdapterGovernanceWorkspace.js';
import { QualityEvidence } from './quality/QualityEvidence.js';
import { SecurityEvidenceWorkspace } from './quality/SecurityEvidenceWorkspace.js';
import { ScorecardWorkspace } from './quality/ScorecardWorkspace.js';
import { ValidationPlayground } from './developer/ValidationPlayground.js';
import { SoftwareReleases } from './quality/SoftwareReleases.js';
import { CatalogComponents } from './design/CatalogComponents.js';
import { ScaffoldPreview } from './scaffolding/ScaffoldPreview.js';
import { Batch11Workspace } from './scaffolding/Batch11Workspace.js';
import { GoldenPathWorkspace } from './scaffolding/GoldenPathWorkspace.js';
import { readJourneyLink } from './golden-path-links.js';
import { type consoleApi, download } from '../api.js';
import { GitHubEvidence } from './quality/GitHubEvidence.js';
import { LocalizationStudio } from './design/LocalizationStudio.js';
import { BrandingStudio } from './design/BrandingStudio.js';
import { AwsInventoryWorkspace } from './infrastructure/AwsInventoryWorkspace.js';
import { DeveloperGuide } from './developer/DeveloperGuide.js';

import type { ConsoleSession } from '../../contracts.js';

const pageSize = 24;

export function CatalogWorkspace({
  api,
  operator,
  projectId,
  initialGroup,
  openTeams,
  environment,
  tenantId,
}: {
  api: ReturnType<typeof consoleApi>;
  operator: ConsoleSession;
  projectId?: string;
  initialGroup?: 'packages' | 'scaffolds';
  openTeams: () => void;
  environment?: string;
  tenantId?: string;
}) {
  const [groupId, setGroupId] = useState<string>(
    () => initialGroup ?? (readJourneyLink(location.hash) ? 'scaffolds' : 'packages'),
  );
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const group = catalog.groups.find((item) => item.id === groupId) ?? catalog.groups[0];
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = group.entries.filter((entry) => {
    const searchable = JSON.stringify(entry).toLowerCase();
    return terms.every((term) => searchable.includes(term));
  });
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));

  return (
    <>
      <header className="page-heading">
        <h1>Capability catalog</h1>
        <p className="muted">
          Build-time repository inventory · read-only, not a live tenant status.
        </p>
      </header>
      {projectId && (
        <ProvisionedProjectOverview
          key={projectId}
          api={api}
          projectId={projectId}
          onOnboarding={() => {
            setGroupId('scaffolds');
            setQuery('');
            setPage(0);
          }}
          onReadiness={() => {
            setGroupId('readiness');
            setQuery('');
            setPage(0);
          }}
        />
      )}
      <details className="panel catalog-evidence">
        <summary>
          <strong>Repository evidence</strong> · {catalog.historicalResult}
        </summary>
        <p>
          Historical release result: <strong>{catalog.historicalResult}</strong>. Recorded evidence
          is not proof of acceptance for this build, even when package versions match.
        </p>
        <p>
          Historical baseline: <code>{catalog.baselineCommit}</code>
        </p>
        <p>
          {catalog.historicalPackageCount} historical package records.{' '}
          {catalog.orphanedPackages.length} records have no matching current package.
        </p>
        {catalog.orphanedPackages.length > 0 && (
          <details>
            <summary>Unmatched historical packages</summary>
            <ul>
              {catalog.orphanedPackages.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </details>
        )}
        <Button
          type="button"
          variant="outlined"
          onClick={() => download('saplings-capability-catalog.json', catalog)}
        >
          Download catalog
        </Button>
      </details>
      <nav className="tabs catalog-tabs" aria-label="Capability catalog sections">
        {catalog.groups.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={item.id === group.id ? 'page' : undefined}
            onClick={() => {
              setGroupId(item.id);
              setQuery('');
              setPage(0);
            }}
          >
            <span>{item.title}</span> <span className="catalog-count">({item.entries.length})</span>
          </button>
        ))}
      </nav>
      <section className="panel catalog-list">
        <h2>{group.title}</h2>
        <label className="field">
          Search catalog
          <input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
          />
        </label>
        <p role="status">{matches.length} matching entries</p>
        {matches.length === 0 && <p>No matching capabilities.</p>}
        {matches.slice(page * pageSize, (page + 1) * pageSize).map((entry) => (
          <details key={entry.id} className="catalog-entry">
            <summary>
              <strong>{entry.name}</strong>
              <span className="catalog-meta">
                {' '}
                · {entry.category} · {entry.status}
              </span>
            </summary>
            <dl className="catalog-details">
              {entry.details.map(({ label, value }) => (
                <div key={label}>
                  <dt>
                    <strong>{label}</strong>
                  </dt>
                  <dd style={{ overflowWrap: 'anywhere', margin: '0 0 0.5rem' }}>{value}</dd>
                </div>
              ))}
            </dl>
            {group.id === 'packages' &&
              catalog.packageDocs
                .filter((doc) => doc.name === entry.id)
                .map((doc) => (
                  <details key={doc.name}>
                    <summary>Package integration README · {doc.version}</summary>
                    <p>
                      {doc.path}
                      {doc.truncated ? ' (truncated preview)' : ''}
                    </p>
                    <pre
                      style={{
                        whiteSpace: 'pre-wrap',
                        overflowWrap: 'anywhere',
                        maxHeight: '24rem',
                        overflowY: 'auto',
                      }}
                    >
                      {doc.content}
                    </pre>
                    <Button
                      type="button"
                      variant="outlined"
                      onClick={() => download('package-integration.json', doc)}
                    >
                      Export integration reference
                    </Button>
                  </details>
                ))}
            {group.id === 'adapters' &&
              catalog.adapterSetups
                .filter((setup) => setup.id === entry.id)
                .map((setup) => <AdapterSetup key={setup.id} setup={setup} />)}
          </details>
        ))}
        {pages > 1 && (
          <div className="actions catalog-pagination">
            <Button
              type="button"
              variant="outlined"
              disabled={page === 0}
              onClick={() => setPage((value) => value - 1)}
            >
              Previous page
            </Button>{' '}
            Page {page + 1} of {pages}{' '}
            <Button
              type="button"
              variant="outlined"
              disabled={page + 1 >= pages}
              onClick={() => setPage((value) => value + 1)}
            >
              Next page
            </Button>
          </div>
        )}
      </section>
      {group.id === 'scaffolds' && (
        <>
          <ScaffoldPreview api={api} canInstall={operator.role === 'admin'} />
          <Batch9Workspace api={api} admin={operator.role === 'admin'} />
        </>
      )}
      {group.id === 'scaffolds' && projectId && (
        <section className="panel">
          <h2>Team ownership and administration</h2>
          <p>Manage team membership and roles in the dedicated Teams workspace.</p>
          <Button type="button" onClick={openTeams}>
            Open Teams workspace
          </Button>
        </section>
      )}
      {group.id === 'scaffolds' && projectId && (
        <Batch11Workspace
          key={'batch11:' + projectId}
          api={api}
          projectId={projectId}
          canWrite={['admin', 'editor'].includes(operator.role)}
          admin={operator.role === 'admin'}
        />
      )}
      {group.id === 'scaffolds' && projectId && (
        <GoldenPathWorkspace
          key={'golden-path/' + projectId}
          api={api}
          operator={operator}
          projectId={projectId}
        />
      )}
      {group.id === 'scaffolds' && projectId && (
        <SoftwareReleases key={projectId} api={api} operator={operator} projectId={projectId} />
      )}
      {group.id === 'scaffolds' && projectId && (
        <CatalogComponents key={projectId} api={api} operator={operator} projectId={projectId} />
      )}
      {group.id === 'scaffolds' && <InfrastructurePreview />}
      {group.id === 'scaffolds' && <InfrastructureLifecycle api={api} operator={operator} />}
      {group.id === 'scaffolds' && operator.role === 'admin' && <AwsInventoryWorkspace api={api} />}
      {group.id === 'readiness' && projectId && (
        <ScorecardWorkspace key={projectId} api={api} operator={operator} projectId={projectId} />
      )}
      {group.id === 'adapters' && projectId && (
        <AdapterGovernanceWorkspace
          key={projectId}
          api={api}
          operator={operator}
          projectId={projectId}
        />
      )}
      {group.id === 'readiness' && projectId && (
        <SecurityEvidenceWorkspace
          key={JSON.stringify([projectId, tenantId, environment])}
          api={api}
          operator={operator}
          projectId={projectId}
          tenantId={tenantId}
          environment={environment}
        />
      )}
      {group.id === 'readiness' && <QualityEvidence />}
      {group.id === 'readiness' && operator.role === 'admin' && <GitHubEvidence api={api} />}
      {group.id === 'packages' && <DeveloperPlayground />}
      {group.id === 'packages' && <StateResourcePlayground />}
      {group.id === 'packages' && <ToolkitExamples />}
      {group.id === 'packages' && <ComponentPlayground />}
      {group.id === 'packages' && <BrandingStudio />}
      {group.id === 'packages' && <LocalizationStudio />}
      {group.id === 'packages' && (
        <DeveloperGuide key={projectId ?? 'no-project'} api={api} projectId={projectId} />
      )}
      {group.id === 'packages' && query.toLowerCase().includes('validation') && (
        <ValidationPlayground />
      )}
    </>
  );
}
