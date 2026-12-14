import type { ManagedConsoleGrant, ManagedConsoleGrantInput } from '@saplings/types/console';
import type { ConsoleGrant } from '../middleware/operator-policy.js';
type Awaitable<T> = T | Promise<T>;
type Issued = { grant: ManagedConsoleGrant; token: string };
export interface ManagedGrantRepository {
  list(): Awaitable<ManagedConsoleGrant[]>;
  issue(input: ManagedConsoleGrantInput): Awaitable<Issued>;
  rotate(id: string, revision: number): Awaitable<Issued>;
  revoke(id: string): Awaitable<{ id: string; revoked: boolean }>;
  authenticate(header: string): Awaitable<ConsoleGrant | undefined>;
  requestEmergency(
    actor: ConsoleGrant,
    project: string,
    environment: string,
    reason: string,
  ): Awaitable<{ id: string; expires: number }>;
  emergencyList(actor: ConsoleGrant, approvers: readonly string[]): Awaitable<unknown[]>;
  approveEmergency(
    actor: ConsoleGrant,
    id: string,
    approvers: readonly string[],
  ): Awaitable<{ id: string; approved: boolean }>;
  redeemEmergency(actor: ConsoleGrant, id: string): Awaitable<Issued>;
  revokeEmergency(
    actor: ConsoleGrant,
    id: string,
    approvers: readonly string[],
  ): Awaitable<{ id: string; revoked: boolean }>;
}
