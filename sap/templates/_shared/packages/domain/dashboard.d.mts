export type DashboardRule =
  | { label: string; kind: 'sum'; field: string }
  | { label: string; kind: 'count'; field: string; equals: string | boolean };

export interface DashboardProfile {
  title: string;
  primary: string;
  metrics: DashboardRule[];
}

export function dashboardMetrics(
  profile: DashboardProfile,
  records: readonly { result?: Record<string, unknown> }[],
): { label: string; value: number | null }[];
