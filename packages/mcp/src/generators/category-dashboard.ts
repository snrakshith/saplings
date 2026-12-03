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
  'b2b-saas': {
    title: 'Organization and seat quotes',
    primary: '#1d4ed8',
    metrics: [sum('Quoted seats', 'seats'), sum('Quoted USD minor units', 'totalMinor')],
  },
  'b2c-saas': {
    title: 'Checkout activity',
    primary: '#9a3412',
    metrics: [
      sum('Quoted USD minor units', 'totalMinor'),
      sum('Quoted discounts in minor units', 'discountMinor'),
    ],
  },
  'ai-saas': {
    title: 'Text processing activity',
    primary: '#6d28d9',
    metrics: [sum('Input words', 'inputWords'), sum('Output words', 'outputWords')],
  },
  'project-management': {
    title: 'Project delivery',
    primary: '#0f766e',
    metrics: [
      sum('Estimated hours', 'estimateHours'),
      count('Completed projects', 'status', 'completed'),
      count('High priority', 'priority', 'high'),
    ],
  },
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
  'white-label-saas': {
    title: 'Brand portfolio',
    primary: '#9d174d',
    metrics: [
      count('Brand drafts', 'status', 'draft'),
      count('Archived drafts', 'status', 'archived'),
      count('Verified domains', 'verified', true),
    ],
  },
  'mobile-saas': {
    title: 'Task capture and synchronization',
    primary: '#166534',
    metrics: [sum('Estimated minutes', 'minutes'), count('Open tasks', 'status', 'open')],
  },
  'data-analytics-saas': {
    title: 'Dataset analytics',
    primary: '#075985',
    metrics: [sum('Input observations', 'count'), sum('Aggregate sum', 'sum')],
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
