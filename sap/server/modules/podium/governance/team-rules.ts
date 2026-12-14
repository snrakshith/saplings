import {createHash} from 'node:crypto';
import {InputError} from '../delivery/input.ts';
type Permission = 'read' | 'invite' | 'members' | 'roles' | 'transfer';
export type Rules = { allow: Permission[]; deny: Permission[] };
type Role = Rules & { id: string; name: string; revision: number; status: string };
const permissions: Permission[] = ['read', 'invite', 'members', 'roles', 'transfer'];
const delegated: Permission[] = ['read', 'invite'];
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const key = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value))
    throw new InputError('Invalid team or role key.');
  return value;
};
const principal = (value: unknown): string => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:@-]{1,128}$/.test(value))
    throw new InputError('Invalid principal.');
  return value;
};
const revision = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new InputError('Invalid revision.');
  return value;
};
const label = (value: unknown): string => {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 100 ||
    /[\x00-\x1f\x7f]/.test(value)
  )
    throw new InputError('Invalid name.');
  return value.trim();
};
export function rules(value: unknown): Rules {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new InputError('Invalid role rules.');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 2) throw new InputError('Invalid role rules.');
  const parse = (v: unknown): Permission[] => {
    if (
      !Array.isArray(v) ||
      v.length > delegated.length ||
      v.some((p) => !delegated.includes(p)) ||
      new Set(v).size !== v.length
    )
      throw new InputError('Unsupported delegated permissions.');
    return [...v].sort();
  };
  return { allow: parse(data.allow), deny: parse(data.deny) };
}
