import { useState } from 'react';
import { Alert, Button, EmptyState, Input, Skeleton } from '@saplings/murphi-ui';
import { useCounter } from '@saplings/uikit/hooks/standard';
import { createPluginRegistry } from '@saplings/plugins';
import {
  createCollaborationService,
  createMemoryRevisionStore,
} from '@saplings/sdk/collaboration';
import { message } from '../../api.js';

export function ComponentPlayground() {
  const [variant, setVariant] = useState<'outlined' | 'text'>('outlined');
  const [disabled, setDisabled] = useState(false);
  const clicks = useCounter();
  const [output, setOutput] = useState('');
  const [busy, setBusy] = useState(false);
  const [scenario, setScenario] = useState('ready');
  const [focused, setFocused] = useState(false);
  return (
    <details className="panel">
      <summary>Components, plugins and collaboration fixtures</summary>
      <p>
        Interactive examples using the published component and actual SDK primitives. No host
        configuration changes.
      </p>
      <label className="field">
        Component state
        <select value={scenario} onChange={(event) => setScenario(event.target.value)}>
          {['ready', 'loading', 'empty', 'error', 'disabled', 'focus'].map((state) => (
            <option key={state}>{state}</option>
          ))}
        </select>
      </label>
      <div aria-label="Component state example" aria-busy={scenario === 'loading'}>
        {scenario === 'loading' ? (
          <div>
            <Skeleton aria-hidden="true" height={48} />
            <p role="status">Loading sample records…</p>
          </div>
        ) : scenario === 'empty' ? (
          <div role="status">
            <EmptyState title="No records match the fixture." />
          </div>
        ) : scenario === 'error' ? (
          <Alert severity="error">
            Fixture request failed.{' '}
            <Button type="button" onClick={() => setScenario('ready')}>
              Retry
            </Button>
          </Alert>
        ) : (
          <>
            <Input
              label="Focus and disabled input fixture"
              disabled={scenario === 'disabled'}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
            />
            <Button
              type="button"
              disabled={scenario === 'disabled'}
              onClick={() => clicks.increment()}
            >
              Sample action
            </Button>
            {scenario === 'focus' && (
              <p role="status">
                {focused ? 'Input focused.' : 'Tab to or click the sample input.'}
              </p>
            )}
          </>
        )}
      </div>
      <label className="field">
        Button variant
        <select
          value={variant}
          onChange={(event) => setVariant(event.target.value === 'text' ? 'text' : 'outlined')}
        >
          <option value="outlined">Outlined</option>
          <option value="text">Text</option>
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={disabled}
          onChange={(event) => setDisabled(event.target.checked)}
        />{' '}
        Disable button
      </label>
      <Button
        type="button"
        variant={variant}
        disabled={disabled}
        onClick={() => clicks.increment()}
      >
        Component preview
      </Button>
      <p role="status">Clicks: {clicks.value}</p>
      <Button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const plugins = createPluginRegistry(() => true);
            plugins.register({
              manifest: { id: 'fixture', apiVersion: 1, permissions: [] },
              async execute() {
                return 'fixture result';
              },
            });
            const ctx = { tenantId: 'demo', actorId: 'author' };
            const invoked = await plugins.invoke(ctx, 'fixture', {});
            plugins.setEnabled('fixture', false);
            const inactive = plugins.list();
            let denied = false;
            try {
              await plugins.invoke(ctx, 'fixture', {});
            } catch {
              denied = true;
            }
            plugins.revoke('fixture');
            const collaboration = createCollaborationService<string, typeof ctx>({
              store: createMemoryRevisionStore<string>(),
              authorize: (actor, scope) => actor.tenantId === scope.tenantId,
              parse: (value) => String(value),
            });
            const scope = { tenantId: 'demo', documentId: 'sample' };
            const revision = await collaboration.save(ctx, scope, 0, 'first revision');
            let conflict = false;
            try {
              await collaboration.save(ctx, scope, 0, 'stale edit');
            } catch {
              conflict = true;
            }
            setOutput(
              JSON.stringify(
                { invoked, inactive, denied, remaining: plugins.list(), revision, conflict },
                null,
                2,
              ),
            );
          } catch (error) {
            setOutput(message(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        Run lifecycle and revision fixtures
      </Button>
      {output && (
        <pre role="status" style={{ whiteSpace: 'pre-wrap' }}>
          {output}
        </pre>
      )}
    </details>
  );
}
