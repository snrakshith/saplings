import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, type consoleApi } from '../../api.js';

type ReferenceKind = 'documentation' | 'integration';
type Reference = {
  id: string;
  name: string;
  description: string;
  snippet?: string;
  version?: string;
  status?: string;
  liveVerified?: boolean;
};
type Page = { items: Reference[]; next: number | null; total: number };

export function DeveloperReferenceSearch({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [kind, setKind] = useState<ReferenceKind>('documentation');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<Page>();
  const [detail, setDetail] = useState<{ id: string; data: unknown }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function search(offset = 0) {
    setPage(undefined);
    setDetail(undefined);
    await run(async () => {
      setPage(
        await api<Page>('/developer-tools', 'POST', {
          tool: 'search_reference',
          arguments: { kind, query: query.trim(), offset, limit: 20 },
        }),
      );
    });
  }
  async function open(item: Reference) {
    setDetail(undefined);
    await run(async () => {
      const data = await api('/developer-tools', 'POST', {
        tool: kind === 'documentation' ? 'get_package_api' : 'get_adapter_contract',
        arguments: kind === 'documentation' ? { package: item.id } : { id: item.id },
      });
      setDetail({ id: item.id, data });
    });
  }
  function reset() {
    setPage(undefined);
    setDetail(undefined);
    setError('');
  }
  return (
    <section className="panel" aria-label="Developer reference search">
      <h2>Documentation and integrations</h2>
      <p>
        Search bundled package guides and adapter contracts. Results are catalog metadata, not
        private project files or proof of a live integration.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <fieldset disabled={busy}>
          <label className="field">
            Reference category
            <select
              value={kind}
              onChange={(event) => {
                setKind(event.target.value === 'integration' ? 'integration' : 'documentation');
                reset();
              }}
            >
              <option value="documentation">Package documentation</option>
              <option value="integration">Integration adapters</option>
            </select>
          </label>
          <label className="field">
            Search reference
            <input
              required
              maxLength={100}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                reset();
              }}
            />
          </label>
          <Button type="submit" disabled={!query.trim()}>
            Search references
          </Button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {page && (
        <>
          <p role="status">{page.total} matching references</p>
          <ul>
            {page.items.map((item) => (
              <li key={item.id}>
                <strong>{item.name}</strong> {item.version && ' · ' + item.version}
                <p>{item.description}</p>
                {item.snippet && <p>{item.snippet}</p>}
                {item.status && (
                  <p>
                    {item.status} ·{' '}
                    {item.liveVerified
                      ? 'Live verified in catalog'
                      : 'Live verification not recorded'}
                  </p>
                )}
                <Button type="button" disabled={busy} onClick={() => void open(item)}>
                  Open reference
                </Button>
                {detail?.id === item.id && (
                  <pre
                    style={{
                      whiteSpace: 'pre-wrap',
                      overflowWrap: 'anywhere',
                      maxHeight: '24rem',
                      overflowY: 'auto',
                    }}
                  >
                    {JSON.stringify(detail.data, null, 2)}
                  </pre>
                )}
              </li>
            ))}
          </ul>
          {page.next !== null && (
            <Button type="button" disabled={busy} onClick={() => void search(page.next!)}>
              Next references
            </Button>
          )}
        </>
      )}
    </section>
  );
}
