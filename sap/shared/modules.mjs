export const modules = Object.freeze([
  { id: 'siza', name: 'Siza', source: 'apps/siza', snapshot: 'reference/siza', status: 'partial', scope: 'Configuration versions; remaining business applications, flags and content pending' },
  { id: 'podium', name: 'Podium', source: 'platforms/podium', snapshot: 'reference/podium', status: 'copied', scope: 'Developer portal, delivery, storage and provisioning' },
  { id: 'harbor', name: 'Harbor', source: 'platforms/harbor', snapshot: 'reference/harbor', status: 'copied', scope: 'API gateway and administration' },
  { id: 'kingsman', name: 'Kingsman', source: 'platforms/kingsmen', snapshot: 'reference/kingsmen', status: 'copied', scope: 'Identity, policy and access management' },
  { id: 'pigeon', name: 'Pigeon', source: 'platforms/kingsmen/pigeon', snapshot: 'reference/kingsmen/pigeon', status: 'copied', scope: 'Notifications, templates and delivery' },
  { id: 'pulse', name: 'Pulse', source: 'platforms/pulse', snapshot: 'reference/pulse', status: 'partial', scope: 'Event ingestion and listing; analytics and remaining APIs pending' },
  { id: 'kubera', name: 'Kubera', source: 'platforms/kubera', snapshot: 'reference/kubera', status: 'copied', scope: 'Billing, payments and worker workflows' },
]);
