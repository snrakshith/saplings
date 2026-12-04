type Rule =
  | { label: string; kind: 'sum'; field: string }
  | { label: string; kind: 'count'; field: string; equals: string | boolean };

interface Profile {
  title: string;
  primary: string;
  metrics: Rule[];
}

const sum = (label: string, field: string): Rule => ({ label, kind: 'sum', field });
const count = (label: string, field: string, equals: string | boolean): Rule => ({
  label,
  kind: 'count',
  field,
  equals,
});

const profiles: Record<string, Profile> = {
  'api-as-a-service': {
    title: 'API usage and credentials',
    primary: '#334155',
    metrics: [sum('Metered requests', 'quantity')],
  },
  'enterprise-saas': {
    title: 'Governance decisions',
    primary: '#4338ca',
    metrics: [
      count('Pending review', 'status', 'pending-review'),
      count('Approved decisions', 'status', 'approved'),
    ],
  },
  'mobile-saas': {
    title: 'Task capture and synchronization',
    primary: '#166534',
    metrics: [sum('Estimated minutes', 'minutes'), count('Open tasks', 'status', 'open')],
  },
  'internal-enterprise-tools': {
    title: 'Internal request management',
    primary: '#854d0e',
    metrics: [
      sum('Estimated cost (minor units)', 'amountMinor'),
      count('Requires approval', 'requiresApproval', true),
      count('Approved requests', 'status', 'approved'),
    ],
  },
};

export function categoryDashboard(id: string): Profile {
  const profile = Object.hasOwn(profiles, id) ? profiles[id] : undefined;
  if (!profile) throw Error('Unknown category dashboard: ' + id);
  return profile;
}
