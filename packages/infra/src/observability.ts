import { validateWorkload, type InfrastructurePlan } from './workload.js';

/** Prometheus Operator resources for an existing, trusted monitoring installation. */
export function createMonitoringPlan(input: unknown, metricsPath = '/metrics'): InfrastructurePlan {
  const workload = validateWorkload(input);
  if (typeof metricsPath !== 'string' || !/^\/[a-zA-Z0-9/_-]{1,127}$/.test(metricsPath))
    throw Error('Invalid metrics path');
  const { name, namespace, environment } = workload;
  const labels = { 'app.kubernetes.io/name': name, 'saplings.io/environment': environment };
  const metadata = { name, namespace, labels };
  const monitor = {
    apiVersion: 'monitoring.coreos.com/v1',
    kind: 'ServiceMonitor',
    metadata,
    spec: {
      selector: { matchLabels: labels },
      namespaceSelector: { matchNames: [namespace] },
      endpoints: [{ port: 'http', path: metricsPath, interval: '30s', scrapeTimeout: '10s' }],
    },
  };
  const rule = {
    apiVersion: 'monitoring.coreos.com/v1',
    kind: 'PrometheusRule',
    metadata,
    spec: {
      groups: [
        {
          name: name + '-availability',
          rules: [
            {
              alert: 'SaplingsWorkloadUnavailable',
              expr: 'absent(up{namespace="' + namespace + '",service="' + name + '"} == 1)',
              for: '5m',
              labels: { severity: 'critical', environment },
              annotations: { summary: 'No healthy scrape target for ' + namespace + '/' + name },
            },
          ],
        },
      ],
    },
  };
  return {
    files: [
      { path: 'infra/service-monitor.json', content: JSON.stringify(monitor, null, 2) + '\n' },
      { path: 'infra/alert-rules.json', content: JSON.stringify(rule, null, 2) + '\n' },
    ],
    commands: [],
    notes: [
      'Requires Prometheus Operator CRDs and selectors that include these resources.',
      'Verify actual scrape labels, metrics endpoint authorization, CNI access and alert routing.',
      'Logs, traces, retention and remote storage require a separately qualified telemetry stack.',
    ],
  };
}
