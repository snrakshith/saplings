import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../api.js';
import { FormError } from '../forms/FormError.js';

type Plans = typeof import('virtual:saplings-console-scaffolds').default;

export function ScaffoldPreview() {
  const [plans, setPlans] = useState<Plans>([]);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState('');
  const [file, setFile] = useState('');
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
  const plan = plans.find((entry) => entry.id === profile)?.plan;
  return (
    <section className="panel">
      <h2>MCP scaffold preview</h2>
      <p>
        Generated with the canonical MCP application tools at build time using the example name
        saplings-console-preview. Review files and commands before applying them locally. Nothing is
        executed.
      </p>
      <FormError error={error} />
      <label className="field">
        Scaffold profile
        <select
          value={profile}
          onChange={(event) => {
            setProfile(event.target.value);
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
