import { useState, useSyncExternalStore } from 'react';
import { Button } from '@saplings/murphi-ui';
import { useCounter, useAsync } from '../../../../../packages/hooks/src/index.js';
import { createStore } from '../../../../../packages/state/src/store.js';
import { createFormController } from '../../../../../packages/forms/src/controller.js';
import { z } from '@saplings/validations/native';
import { createTheme, toNativeTypography, controlMetrics } from '@saplings/ui-core';

const schema = z
  .object({
    profile: z.object({ email: z.string().email(), name: z.string().min(1) }).strict(),
  })
  .strict();
const initial = { profile: { email: 'invalid', name: '' } };

export function ToolkitExamples() {
  const counter = useCounter();
  const [store] = useState(() => createStore({ count: 0 }));
  const shared = useSyncExternalStore(store.subscribe, store.getState);
  const request = useAsync(async (signal, fail: boolean) => {
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    signal.throwIfAborted();
    if (fail) throw Error('Synthetic request failed');
    return ['catalog', 'analytics'];
  });
  const [form] = useState(() =>
    createFormController<typeof initial>(
      initial,
      {
        async safeParseAsync(value) {
          const parsed = schema.safeParse(value);
          if (!parsed.success) return parsed;
          await Promise.resolve();
          if (parsed.data.profile.email === 'taken@example.test')
            return {
              success: false,
              error: {
                issues: [{ path: ['profile', 'email'], message: 'Fixture email already used' }],
              },
            };
          return parsed;
        },
      },
      async () => {},
    ),
  );
  const state = useSyncExternalStore(form.subscribe, form.getSnapshot);
  const [submitted, setSubmitted] = useState(false);
  const [preview, setPreview] = useState('ready');
  return (
    <details className="panel">
      <summary>Hooks, state, forms and native capabilities</summary>
      <p>Local deterministic fixtures; no provider or application data.</p>
      <h3>Hooks and shared state</h3>
      <Button onClick={() => counter.increment()}>Increment hook</Button>
      <Button onClick={() => store.setState((old) => ({ count: old.count + 1 }))}>
        Increment store
      </Button>
      <Button
        onClick={() => {
          counter.reset();
          store.setState({ count: 0 });
        }}
      >
        Reset counters
      </Button>
      <p role="status">
        Hook: {counter.value}; shared store: {shared.count}
      </p>
      <Button onClick={() => void request.run(false).catch(() => {})}>Fetch fixture</Button>
      <Button onClick={() => void request.run(true).catch(() => {})}>Fail fixture</Button>
      <Button onClick={request.cancel}>Cancel fixture</Button>
      <p role="status">
        Request: {request.state.status}
        {request.state.status === 'success' && ': ' + request.state.data.join(', ')}
      </p>
      <h3>Nested form and asynchronous validation</h3>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(false);
          void form.submit().then(setSubmitted);
        }}
      >
        <fieldset disabled={state.submitting}>
          <label className="field">
            Fixture name
            <input
              value={state.values.profile.name}
              onChange={(event) => {
                setSubmitted(false);
                form.setField(['profile', 'name'], event.target.value);
              }}
            />
          </label>
          <label className="field">
            Fixture email
            <input
              type="email"
              value={state.values.profile.email}
              onChange={(event) => {
                setSubmitted(false);
                form.setField(['profile', 'email'], event.target.value);
              }}
            />
          </label>
          <Button type="submit">Validate nested form</Button>
          <Button
            type="button"
            onClick={() => {
              form.reset();
              setSubmitted(false);
            }}
          >
            Reset form
          </Button>
        </fieldset>
      </form>
      {state.issues.length > 0 && (
        <ul role="alert">
          {state.issues.map((issue, i) => (
            <li key={i}>
              {issue.path.map(String).join('.')}: {issue.message}
            </li>
          ))}
        </ul>
      )}
      {submitted && <p role="status">Fixture accepted.</p>}
      <h3>Component states</h3>
      <label className="field">
        Preview state
        <select value={preview} onChange={(event) => setPreview(event.target.value)}>
          {['ready', 'loading', 'empty', 'error', 'disabled', 'focus'].map((kind) => (
            <option key={kind}>{kind}</option>
          ))}
        </select>
      </label>
      <div aria-busy={preview === 'loading'}>
        {preview === 'loading' ? (
          <p role="status">Loading fixture…</p>
        ) : preview === 'empty' ? (
          <p role="status">No results.</p>
        ) : preview === 'error' ? (
          <p role="alert">Fixture request failed.</p>
        ) : (
          <button
            type="button"
            disabled={preview === 'disabled'}
            style={
              preview === 'focus'
                ? { outline: '3px solid currentColor', outlineOffset: 3 }
                : undefined
            }
          >
            Preview control
          </button>
        )}
      </div>
      <h3>Native capability reference</h3>
      <p>
        Web preview only. Murphi UI uses DOM controls; Murph AppUI uses React Native primitives.
        Shared design tokens do not make DOM APIs portable.
      </p>
      <p>
        Native design preview (simulated metrics): body text{' '}
        {toNativeTypography('body1', createTheme()).fontSize} dp; medium control{' '}
        {controlMetrics().minHeight} dp.
      </p>
      <ul>
        <li>Button and forms: platform-specific inputs and accessibility events.</li>
        <li>Feedback and empty state: native and web components with shared semantic intent.</li>
        <li>
          Page header and metric card: native component exports; device behavior requires native
          runtime acceptance.
        </li>
      </ul>
    </details>
  );
}
