import { useState } from 'react';
import { createTelemetryStackPlan, type InfrastructurePlan } from '@saplings/infra';
import { Button } from '@saplings/murphi-ui';
import { download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

export function TelemetryPlanner() {
  const [input, setInput] = useState(
    JSON.stringify(
      {
        namespace: 'monitoring',
        applicationNamespaces: ['application'],
        storageClass: 'encrypted-gp3',
        grafanaAdminSecret: 'grafana-admin',
        alertmanagerConfigSecret: 'alertmanager-routing',
        region: 'ap-south-1',
        lokiChunksBucket: '',
        lokiRulerBucket: '',
        lokiAdminBucket: '',
        tempoBucket: '',
        collectorImage: '',
        charts: { metrics: '', logs: '', traces: '', collector: '' },
        endpoints: {
          prometheus: 'http://prometheus.monitoring.svc.cluster.local:9090',
          loki: 'http://loki.monitoring.svc.cluster.local:80',
          tempoQuery: 'http://tempo-query.monitoring.svc.cluster.local:3200',
          tempoOtlp: 'http://tempo-distributor.monitoring.svc.cluster.local:4318',
        },
      },
      null,
      2,
    ),
  );
  const [plan, setPlan] = useState<InfrastructurePlan>();
  const [error, setError] = useState('');
  function render() {
    try {
      setPlan(createTelemetryStackPlan(JSON.parse(input)));
      setError('');
    } catch (cause) {
      setPlan(undefined);
      setError(message(cause));
    }
  }
  return (
    <section className="panel">
      <h2>Shared observability stack</h2>
      <p>Generate private Grafana, Prometheus, Loki, Tempo, Alertmanager and collector values.</p>
      <label className="field">
        Reviewed chart digests, storage and service bindings (JSON; no credentials)
        <textarea
          rows={14}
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
        Generate telemetry plan
      </Button>
      {plan && (
        <>
          {plan.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <Button type="button" onClick={() => download('telemetry-plan.json', plan)}>
            Download telemetry plan
          </Button>
        </>
      )}
    </section>
  );
}
