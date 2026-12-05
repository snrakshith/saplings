import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, download, message } from '../api.js';
import { FormError } from '../forms/FormError.js';

type Plans = typeof import('virtual:saplings-console-scaffolds').default;

export function ScaffoldPreview({ api }: { api: ReturnType<typeof consoleApi> }) {
  const [plans, setPlans] = useState<Plans>([]);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState('');
  const [file, setFile] = useState('');
  const [name, setName] = useState('saplings-console-preview');
  const [generated, setGenerated] = useState<Plans[number]['plan']>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    import('virtual:saplings-console-scaffolds').then(
      ({ default: plans }) => {
        if (!active) return;
        setPlans(plans);
        setProfile(plans[0]?.id ?? '');
        setFile(plans[0]?.plan.files[0]?.path ?? '');
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const plan = generated ?? plans.find((entry) => entry.id === profile)?.plan;
  return (
    <section className="panel">
      <h2>MCP scaffold preview</h2>
      <p>
        The initial example is generated at build time. Customize the application name and invoke
        canonical MCP generation on the server. Review and download the plan; no commands are executed.
      </p>
      <FormError error={error} />
      <label className="field">
        Scaffold profile
        <select
          value={profile}
          disabled={busy}
          onChange={(event) => {
            setProfile(event.target.value);
            setGenerated(undefined);
            setFile(
              plans.find((entry) => entry.id === event.target.value)?.plan.files[0]?.path ?? '',
            );
          }}
        >
          {plans.map(({ id }) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Application name
        <input
          value={name}
          maxLength={64}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <Button
        type="button"
        disabled={busy || !profile || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const category = profile.startsWith('category/');
            const next = await api<Plans[number]['plan']>('/developer-tools', 'POST', {
              tool: category ? 'create_category_application' : 'create_application',
              arguments: category
                ? { name, category: profile.slice(9) }
                : { name, profile },
            });
            setGenerated(next);
            setFile(next.files[0]?.path ?? '');
          } catch (cause) {
            setError(message(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        Generate customized plan
      </Button>
      {plan && (
        <>
          <p>{plan.files.length} generated files</p>
          {plan.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <label className="field">
            Preview file
            <select value={file} onChange={(event) => setFile(event.target.value)}>
              {plan.files.map(({ path }) => (
                <option key={path} value={path}>
                  {path}
                </option>
              ))}
            </select>
          </label>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: '24rem',
              overflowY: 'auto',
            }}
          >
            {plan.files.find((entry) => entry.path === file)?.content}
          </pre>
          <h3>Suggested commands</h3>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {plan.commands.join('\n')}
          </pre>
          <Button type="button" onClick={() => download(profile + '.generation-plan.json', plan)}>
            Download generation plan
          </Button>
        </>
      )}
    </section>
  );
}
