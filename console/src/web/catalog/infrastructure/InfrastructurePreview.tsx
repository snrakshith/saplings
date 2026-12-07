import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';
import { WorkloadPlanner } from './WorkloadPlanner.js';
import { TelemetryPlanner } from './TelemetryPlanner.js';
import { InfisicalPlanner } from './InfisicalPlanner.js';

type Plans = typeof import('virtual:saplings-console-infrastructure').default;

export function InfrastructurePreview() {
  const [plans, setPlans] = useState<Plans>([]);
  const [selected, select] = useState('');
  const [file, setFile] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    import('virtual:saplings-console-infrastructure').then(
      ({ default: plans }) => {
        if (!active) return;
        setPlans(plans);
        select(plans[0]?.id ?? '');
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
  const current = plans.find((entry) => entry.id === selected);
  return (
    <>
      <WorkloadPlanner />
      <TelemetryPlanner />
      <InfisicalPlanner />
      <section className="panel">
        <h2>Infrastructure and observability plans</h2>
        <p>
          Shared infrastructure reference previews. No commands run and no resources are created.
        </p>
        <FormError error={error} />
        <label className="field">
          Infrastructure template
          <select
            value={selected}
            onChange={(event) => {
              select(event.target.value);
              setFile(
                plans.find((entry) => entry.id === event.target.value)?.plan.files[0]?.path ?? '',
              );
            }}
          >
            {plans.map(({ id }) => (
              <option key={id} value={id}>
                {id.replace(/^generate_/, '').replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        {current && (
          <>
            <p>{current.description}</p>
            {current.plan.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
            <label className="field">
              Infrastructure file
              <select value={file} onChange={(event) => setFile(event.target.value)}>
                {current.plan.files.map(({ path }) => (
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
              {current.plan.files.find((entry) => entry.path === file)?.content}
            </pre>
            <h3>Validation commands</h3>
            <pre style={{ whiteSpace: 'pre-wrap' }}>
              {current.plan.commands.join('\n') || 'Follow the reference notes.'}
            </pre>
            <Button
              type="button"
              onClick={() => download(selected + '.infrastructure-plan.json', current.plan)}
            >
              Download infrastructure plan
            </Button>
          </>
        )}
      </section>
    </>
  );
}
