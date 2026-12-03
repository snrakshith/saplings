import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Canonical checked-in reference assets shared by the MCP and console builds. */
export function referenceTemplates(root) {
  const groups = {
    'saas-category-templates': ['Templates/manifest.json'],
    kingsman: ['starter/examples/platform/RealmConfig-full.json'],
    harbor: ['starter/examples/platform/GatewayConfig.json'],
    helm: [
      'infra/helm/sapling-quality/Chart.yaml',
      'infra/helm/sapling-quality/values.yaml',
      'infra/helm/sapling-quality/templates/runner.yaml',
    ],
    kubernetes: ['deploy/kubernetes/api.example.yaml'],
    quality: [
      'starter/examples/configs/fullstack-quality-profile.ts',
      'starter/examples/configs/openapi.yaml',
      'infra/kubernetes/chaos-pod.yaml',
    ],
    observability: [
      'starter/examples/observability/README.md',
      'starter/examples/observability/compose.yaml',
      'starter/examples/observability/grafana/dashboard.json',
      'starter/examples/observability/grafana/provider.yaml',
      'starter/examples/observability/prometheus/alerts.yaml',
      'starter/examples/observability/prometheus/prometheus.yaml',
      'starter/examples/observability/slos.md',
    ],
    aws: readdirSync(join(root, 'infra/opentofu/aws'))
      .filter((name) => name.endsWith('.tf') || name === 'README.md')
      .sort()
      .map((name) => 'infra/opentofu/aws/' + name),
  };
  return Object.fromEntries(
    Object.entries(groups).map(([name, paths]) => [
      name,
      paths.map((path) => {
        const content = readFileSync(join(root, path), 'utf8');
        if (Buffer.byteLength(content) > 65536) throw Error('MCP template too large: ' + path);
        return { path, content };
      }),
    ]),
  );
}
