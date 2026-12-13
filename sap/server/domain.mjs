import { randomUUID } from 'node:crypto';

export function validName(name) {
  return typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,119}$/.test(name);
}

export function nextVersion(current, bumpType) {
  if (!current) return '1.0.0';
  const [major, minor, patch] = current.split('.').map(Number);
  // Siza's existing default increments the patch component.
  return bumpType === 'major' ? (major + 1) + '.0.0' : [major, minor, patch + 1].join('.');
}

export function configInput(body) {
  if (!body || typeof body !== 'object' || !validName(body.name) ||
      !body.data || typeof body.data !== 'object' || Array.isArray(body.data) ||
      !['major', 'minor', 'patch', undefined].includes(body.bumpType)) return null;
  return { name: body.name, data: body.data, bumpType: body.bumpType };
}

export function eventInput(body) {
  if (!body || !validName(body.projectId) || !['development', 'staging', 'production'].includes(body.environment) ||
      typeof body.event !== 'string' || !body.event.trim() || body.event.length > 120 ||
      typeof body.distinctId !== 'string' || !body.distinctId.trim() || body.distinctId.length > 200 ||
      (body.eventId !== undefined && !validName(body.eventId)) ||
      (body.properties !== undefined && (!body.properties || typeof body.properties !== 'object' || Array.isArray(body.properties)))) return null;
  return { projectId: body.projectId, environment: body.environment, event: body.event, distinctId: body.distinctId,
    eventId: body.eventId ?? randomUUID(), properties: body.properties ?? {}, receivedAt: new Date() };
}
