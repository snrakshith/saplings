import { EmptyFeature, FeatureOverview } from '../../components/FeatureOverview.js';
import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { message, parseJson } from '../../api.js';
import {
  ConfigReleaseControls,
  TargetRuleEditor,
  type ConfigRelease,
  type ReleaseEvent,
} from './ConfigReleaseControls.js';
import { TypedConfigEditor } from './TypedConfigEditor.js';
import { ConfigDiff } from './ConfigDiff.js';
import { ConfigGovernance, type ConfigDescriptor } from './ConfigGovernance.js';

export type Request = <T>(path: string, body?: unknown, signal?: AbortSignal) => Promise<T>;
type Revision = {
  number: number;
  state: string;
  value: Record<string, unknown>;
  author: string;
  reviewer?: string;
};
type History = {
  latest: number;
  published: number | null;
  versions: Revision[];
  next?: number | null;
  publishedRevision?: Revision;
  descriptor?: ConfigDescriptor;
  release?: ConfigRelease | null;
  archived?: boolean;
  releaseEvents?: ReleaseEvent[];
  timeline?: { events: ReleaseEvent[]; next: number | null };
  safety?: { revision: number; digest: string; certified: boolean }[];
};

export function RemoteConfig({ request }: { request: Request }) {
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [documents, setDocuments] = useState<{ key: string; audience: string }[]>([]);
  const [selected, setSelected] = useState('');
  const [history, setHistory] = useState<History>();
  const [json, setJson] = useState('{}');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [validation, setValidation] = useState<{
    key: string;
    revision: number;
    json: string;
    schemaVersion: number | null;
  }>();
  useEffect(() => {
    let active = true;
    setLoadingDocuments(true);
    setDocuments([]);
    setSelected('');
    setHistory(undefined);
    setError('');
    request<{ documents: typeof documents }>('/config').then(
      ({ documents }) => {
        if (!active) return;
        setDocuments(documents);
        setLoadingDocuments(false);
        setSelected(documents[0]?.key ?? '');
      },
      (error) => {
        if (active) {
          setError(message(error));
          setLoadingDocuments(false);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [request]);
  useEffect(() => {
    if (!selected) return;
    let active = true;
    request<History>('/config/' + encodeURIComponent(selected)).then(
      (history) => {
        if (!active) return;
        setHistory(history);
        setJson(JSON.stringify(history.versions[0]?.value ?? {}, null, 2));
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, [request, selected]);
  const url = '/config/' + encodeURIComponent(selected);
  const latest = history?.versions[0];
  const dirty = Boolean(latest && json !== JSON.stringify(latest.value, null, 2));
  const published =
    history?.publishedRevision ??
    history?.versions.find((item) => item.number === history.published);
  async function validate() {
    if (!history) return;
    setValidation(undefined);
    setBusy(true);
    setError('');
    try {
      const result = await request<{
        valid: boolean;
        revision: number;
        schemaVersion: number | null;
      }>(url, {
        action: 'validate-draft',
        revision: history.latest,
        value: parseJson(json, 'Config'),
      });
      if (result.valid !== true || result.revision !== history.latest)
        throw Error('Invalid validation response.');
      setValidation({
        key: selected,
        revision: result.revision,
        json,
        schemaVersion: result.schemaVersion,
      });
    } catch (cause) {
      setError(message(cause));
    } finally {
      setBusy(false);
    }
  }
  async function change(action: string, from?: number) {
    if (!history) return;
    setBusy(true);
    setError('');
    try {
      await request(url, {
        action,
        revision: history.latest,
        from,
        ...(action === 'restore' && { expectedPublished: history.published }),
        ...(action === 'save' && { value: parseJson(json, 'Config') }),
      });
      const next = await request<History>(url);
      setHistory(next);
      setJson(JSON.stringify(next.versions[0].value, null, 2));
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel feature-panel">
      <FeatureOverview
        title="Remote Config"
        scope="Versioned application configuration"
        description="Review and publish a versioned JSON document for this application."
        metrics={[
          { label: 'Documents', value: loadingDocuments ? '—' : documents.length },
          { label: 'Latest revision', value: history?.latest ?? '—' },
          { label: 'Published revision', value: history?.published ?? '—' },
          {
            label: 'Editor',
            value: dirty ? 'Unsaved changes' : history ? 'Saved revision' : 'Not loaded',
          },
        ]}
      />
      {loadingDocuments && <p role="status">Loading configuration documents…</p>}
      {!loadingDocuments && !error && !documents.length && (
        <EmptyFeature title="No configuration documents">
          Register a configuration document in the application before managing its revisions.
        </EmptyFeature>
      )}
      <label className="field">
        Document
        <select
          value={selected}
          disabled={busy}
          onChange={(event) => {
            setHistory(undefined);
            setError('');
            setSelected(event.target.value);
          }}
        >
          {documents.map(({ key, audience }) => (
            <option key={key} value={key}>
              {key} · {audience}
            </option>
          ))}
        </select>
      </label>
      {error && <p role="alert">{error}</p>}
      {history && (
        <>
          <p role="status">
            Published revision {history.published ?? 'none'} · Latest {latest?.number ?? 0} (
            {latest?.state ?? 'empty'})
          </p>
          <div className="fields config-editor-grid">
            <section>
              <h3>Published JSON</h3>
              <pre className="setup-example">{JSON.stringify(published?.value ?? {}, null, 2)}</pre>
            </section>
            <label className="field">
              Draft JSON
              <textarea
                rows={9}
                value={json}
                disabled={busy}
                readOnly={latest?.state === 'submitted'}
                onChange={(event) => setJson(event.target.value)}
              />
            </label>
          </div>
          {history.descriptor && (
            <TypedConfigEditor
              key={selected + ':' + history.latest}
              descriptor={history.descriptor}
              json={json}
              onChange={setJson}
              request={request}
              url={url}
              revision={history.latest}
              disabled={busy || latest?.state === 'submitted'}
              onBusy={setBusy}
            />
          )}
          <ConfigDiff draft={json} published={published?.value ?? {}} />
          {selected === 'feature-rollout' && (
            <TargetRuleEditor
              key={selected + ':' + history.latest}
              draft={json}
              updateDraft={setJson}
              attributes={history.descriptor?.targetAttributes ?? {}}
              disabled={
                busy ||
                history.archived === true ||
                latest?.state === 'submitted' ||
                history.release?.state === 'pending'
              }
            />
          )}
          <ConfigReleaseControls
            key={selected + ':' + history.latest}
            request={request}
            url={url}
            revision={history.latest}
            published={history.published}
            submitted={latest?.state === 'submitted'}
            flag={selected === 'feature-rollout'}
            archived={history.archived === true}
            release={history.release}
            events={history.timeline?.events ?? history.releaseEvents ?? []}
            timelineNext={history.timeline?.next}
            safety={history.safety ?? []}
            prior={history.versions
              .filter((v) => v.state === 'published' && v.number !== history.published)
              .map((v) => v.number)}
            disabled={busy}
            onBusy={setBusy}
            onChanged={async () => {
              const next = await request<History>(url);
              setHistory(next);
              setJson(JSON.stringify(next.versions[0]?.value ?? {}, null, 2));
            }}
          />
          <div className="actions">
            <Button
              type="button"
              variant="outlined"
              disabled={busy || history.archived === true || latest?.state === 'submitted'}
              onClick={() => void validate()}
            >
              Validate draft without saving
            </Button>
            {validation?.key === selected &&
              validation.revision === history.latest &&
              validation.json === json && (
                <p role="status">
                  Draft matches registered schema {validation.schemaVersion ?? '(host validator)'}{' '}
                  and current published compatibility rules. Saving and approval revalidate.
                </p>
              )}
            <Button
              disabled={
                busy ||
                history.archived === true ||
                latest?.state === 'submitted' ||
                history.release?.state === 'pending'
              }
              onClick={() => void change('save')}
            >
              Save draft
            </Button>
            {latest?.state === 'draft' && (
              <Button disabled={busy || dirty} onClick={() => void change('submit')}>
                Submit for review
              </Button>
            )}
            {latest?.state === 'submitted' && (
              <>
                <Button
                  disabled={busy || history.release?.state === 'pending'}
                  onClick={() => void change('approve')}
                >
                  Approve and publish
                </Button>
                <Button disabled={busy} variant="outlined" onClick={() => void change('reject')}>
                  Reject revision
                </Button>
              </>
            )}
          </div>
          {history.descriptor && (
            <ConfigGovernance
              key={selected + ':' + history.latest}
              request={request}
              url={url}
              descriptor={history.descriptor}
              revision={history.latest}
              disabled={busy || history.archived === true || latest?.state === 'submitted'}
              importDraft={setJson}
              onBusy={setBusy}
            />
          )}
          <h3>Revision history</h3>
          <ul className="rows">
            {history.versions.map((revision) => (
              <li key={revision.number}>
                <span>
                  Revision {revision.number} · {revision.state} · {revision.author}
                  {revision.reviewer && ' · reviewed by ' + revision.reviewer}
                </span>
                {revision.state === 'published' && (
                  <Button
                    variant="outlined"
                    disabled={busy || history.archived === true || latest?.state === 'submitted'}
                    onClick={() => void change('restore', revision.number)}
                  >
                    Restore as draft
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {history.next && (
            <Button
              variant="outlined"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const older = await request<History>(url + '?before=' + history.next);
                  setHistory({
                    ...history,
                    versions: [...history.versions, ...older.versions],
                    next: older.next,
                    releaseEvents: [
                      ...(history.releaseEvents ?? []),
                      ...(older.releaseEvents ?? []),
                    ],
                    safety: [...(history.safety ?? []), ...(older.safety ?? [])],
                  });
                } catch (error) {
                  setError(message(error));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Load older revisions
            </Button>
          )}
        </>
      )}
    </section>
  );
}
