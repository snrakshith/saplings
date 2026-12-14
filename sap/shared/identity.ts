export const roles = ['owner', 'admin', 'editor', 'viewer'] as const;
export type Role = (typeof roles)[number];
export type Permission = 'read' | 'write' | 'members' | 'audit';
export interface Principal { userId: string; tenantId: string; email: string; role: Role; sessionId: string; businessGrants?: Record<string, 'read' | 'write'> }
export interface SessionView { token: string; principal: Principal; expiresAt: string }
export function permits(role: Role, permission: Permission): boolean {
  if (role === 'owner' || role === 'admin') return true;
  return permission === 'read' || (role === 'editor' && permission === 'write');
}
export function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
export function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 12 && value.length <= 128;
}
