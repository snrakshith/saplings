import type { ReactNode } from 'react';

export type FeatureMetric = { label: string; value: ReactNode; note?: string };

export function FeatureOverview({
  title,
  description,
  scope,
  metrics,
  actions,
}: {
  title: string;
  description: string;
  scope?: string;
  metrics?: FeatureMetric[];
  actions?: ReactNode;
}) {
  return (
    <section className="feature-overview" aria-label={title}>
      <div className="feature-overview-heading">
        <div>
          {scope && <span className="feature-eyebrow">{scope}</span>}
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        {actions && <div className="feature-actions">{actions}</div>}
      </div>
      {metrics && (
        <dl className="feature-metrics">
          {metrics.map(({ label, value, note }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
              {note && <p>{note}</p>}
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function EmptyFeature({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="feature-empty">
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

export function LoadingFeature({ label }: { label: string }) {
  return (
    <div className="feature-loading" role="status" aria-live="polite">
      <span>{label}</span>
      <div aria-hidden="true" className="feature-loading-lines">
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}
