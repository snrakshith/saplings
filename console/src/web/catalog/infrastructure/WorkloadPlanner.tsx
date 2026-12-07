import { useState } from 'react';
import { createWorkloadPlan, type InfrastructurePlan } from '@saplings/infra';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function WorkloadPlanner() {
  const [input, setInput] = useState(
    JSON.stringify(
      {
        name: 'my-api',
        namespace: 'my-app',
        environment: 'staging',
        image: '',
        port: 3000,
        healthPath: '/health',
      },
      null,
      2,
    ),
  );
  const [plan, setPlan] = useState<InfrastructurePlan>();
  const [error, setError] = useState('');
  function render() {
    try {
      setPlan(createWorkloadPlan(JSON.parse(input)));
      setError('');
    } catch (cause) {
      setPlan(undefined);
      setError(message(cause));
    }
  }
  return (
    <section className="panel">
      <h2>Reusable workload capability</h2>
      <p>
        Render a private HTTP workload using the same infrastructure API as application templates.
      </p>
      <label className="field">
        Workload configuration (JSON)
        <textarea
          rows={10}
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
        Render workload plan
      </Button>
      {plan && (
        <>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: '24rem',
              overflowY: 'auto',
            }}
          >
            {plan.files[0].content}
          </pre>
          {plan.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <Button type="button" onClick={() => download('workload-plan.json', plan)}>
            Download workload plan
          </Button>
        </>
      )}
    </section>
  );
}
