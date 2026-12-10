import { useState } from 'react';
import { createInfisicalPlan, type InfrastructurePlan } from '@saplings/infra';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function InfisicalPlanner() {
  const [input, setInput] = useState(
    JSON.stringify(
      {
        namespace: 'application',
        name: 'api-runtime',
        environment: 'staging',
        address: 'https://app.infisical.com',
        projectSlug: 'application',
        serviceAccount: 'secret-sync',
        identityReference: 'machine-id',
        secretPath: '/api/runtime',
        targetSecret: 'runtime',
      },
      null,
      2,
    ),
  );
  const [plan, setPlan] = useState<InfrastructurePlan>();
  const [error, setError] = useState('');
  function render() {
    try {
      setPlan(createInfisicalPlan(JSON.parse(input)));
      setError('');
    } catch (cause) {
      setPlan(undefined);
      setError(message(cause));
    }
  }
  return (
    <section className="panel">
      <h2>Infisical secret synchronization</h2>
      <p>Generate same-namespace operator resources. Enter references only, never secret values.</p>
      <label className="field">
        Reviewed connection and machine identity binding (JSON)
        <textarea
          rows={12}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            setPlan(undefined);
            setError('');
          }}
        />
      </label>
      <FormError error={error} />
      <Button type="button" onClick={render}>
        Generate secret sync plan
      </Button>
      {plan && (
        <>
          {plan.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <Button type="button" onClick={() => download('infisical-plan.json', plan)}>
            Download secret sync plan
          </Button>
        </>
      )}
    </section>
  );
}
