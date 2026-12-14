import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';

type Destination = { id: string; kind: 'snapshot' | 'webhook' };
type Definition = {
  id: string;
  version: number;
  label: string;
  inputSchema: Record<string, unknown>;
  steps: { id: string; type: string; destinationRef: string }[];
};
type Review = {
  definition: Definition;
  digest: string;
  requestedBy: string;
  status: string;
  decidedBy?: string;
};
export type Registry = {
  revision: number;
  active: { definition: Definition; digest: string };
  draft: Review | null;
  lastReview: Review | null;
  destinations: Destination[];
  canDraft: boolean;
  canReview: boolean;
};
export type DeliveryConfig = {
  revision: number;
  destinationRef: string;
  destinations: Destination[];
  canWrite: boolean;
};

export function WorkflowVersionReview({
  registry,
  busy,
  draftEditor,
  submit,
}: {
  registry: Registry;
  busy: boolean;
  draftEditor: boolean;
  submit: (input: unknown) => void;
}) {
  const [label, setLabel] = useState(registry.active.definition.label);
  const [destinationRef, setDestination] = useState(
    registry.active.definition.steps[0].destinationRef,
  );
  return (
    <section aria-label="Workflow version review">
      <h4>{draftEditor ? 'Registered workflow version' : 'Workflow approval inbox'}</h4>
      <p>
        Approved version {registry.active.definition.version} · {registry.active.definition.label}
      </p>
      <details>
        <summary>Exact approved definition</summary>
        <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {JSON.stringify(registry.active.definition, null, 2)}
        </pre>
        <p>Digest: {registry.active.digest}</p>
      </details>
      {draftEditor && registry.canDraft && !registry.draft && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit({
              action: 'draft-workflow',
              expectedRevision: registry.revision,
              label: label.trim(),
              destinationRef,
            });
          }}
        >
          <label>
            Workflow label{' '}
            <input
              value={label}
              maxLength={100}
              required
              onChange={(event) => setLabel(event.target.value)}
            />
          </label>
          <label>
            Workflow report destination{' '}
            <select value={destinationRef} onChange={(event) => setDestination(event.target.value)}>
              {registry.destinations.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.id}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="submit"
            disabled={
              busy ||
              !label.trim() ||
              !registry.destinations.some((dest) => dest.id === destinationRef)
            }
          >
            Submit workflow draft
          </Button>
        </form>
      )}
      {registry.draft ? (
        <section>
          <h5>Pending workflow version {registry.draft.definition.version}</h5>
          <p>
            Requested by {registry.draft.requestedBy} · digest {registry.draft.digest}
          </p>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {JSON.stringify(registry.draft.definition, null, 2)}
          </pre>
          {registry.canReview &&
            ['approve-workflow', 'reject-workflow'].map((action) => (
              <Button
                key={action}
                type="button"
                disabled={busy}
                onClick={() => {
                  const draft = registry.draft;
                  if (draft && window.confirm('Decide the exact displayed workflow definition?'))
                    submit({
                      action,
                      expectedRevision: registry.revision,
                      version: draft.definition.version,
                      digest: draft.digest,
                    });
                }}
              >
                {action === 'approve-workflow'
                  ? 'Approve workflow version'
                  : 'Reject workflow version'}
              </Button>
            ))}
        </section>
      ) : (
        <p>No pending workflow version review.</p>
      )}
      {registry.lastReview && (
        <p>
          Last review: v{registry.lastReview.definition.version} · {registry.lastReview.status} ·{' '}
          {registry.lastReview.decidedBy}
        </p>
      )}
    </section>
  );
}
export function ReportDeliveryConfiguration({
  config,
  busy,
  submit,
}: {
  config: DeliveryConfig;
  busy: boolean;
  submit: (input: unknown) => void;
}) {
  const [destinationRef, setDestination] = useState(config.destinationRef);
  return (
    <section aria-label="Report delivery configuration">
      <h4>Report delivery configuration</h4>
      <p>
        Current destination: {config.destinationRef} · revision {config.revision}. New report jobs
        pin this reference; existing schedules are unchanged.
      </p>
      <p>
        Only host-approved references are available. Destination URLs and credentials are not
        exposed.
      </p>
      {config.canWrite && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit({ destinationRef, expectedRevision: config.revision });
          }}
        >
          <label>
            Approved report destination{' '}
            <select value={destinationRef} onChange={(event) => setDestination(event.target.value)}>
              {!config.destinations.some((dest) => dest.id === destinationRef) && (
                <option value={destinationRef} disabled>
                  {destinationRef} (unavailable)
                </option>
              )}
              {config.destinations.map((dest) => (
                <option key={dest.id} value={dest.id}>
                  {dest.id}
                </option>
              ))}
            </select>
          </label>
          <Button
            type="submit"
            disabled={
              busy ||
              destinationRef === config.destinationRef ||
              !config.destinations.some((dest) => dest.id === destinationRef)
            }
          >
            Save report destination
          </Button>
        </form>
      )}
    </section>
  );
}
