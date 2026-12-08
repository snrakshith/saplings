import type { ConsoleAuditEvent } from '../contracts.js';
export type AuditInput = Omit<ConsoleAuditEvent, 'id' | 'at'>;
export type AuditFilters = {
  actor?: string;
  project?: string;
  tenant?: string;
  environment?: string;
  action?: string;
  requestId?: string;
  status?: number | 'intent';
  before?: number;
};
type Awaitable<T> = T | Promise<T>;
export interface AuditRepository {
  appendConsoleAudit(event: AuditInput): Awaitable<void>;
  consoleAudit(filters?: AuditFilters): Awaitable<ConsoleAuditEvent[]>;
}
/** A delivery batch must be read from an ordered, committed sequence. A sink
 * must durably deduplicate the event identifier before returning success. */
export interface AuditDeliveryRepository {
  checkpoint(destination: string): Promise<number>;
  batch(after: number, limit: number): Promise<ConsoleAuditEvent[]>;
  advance(destination: string, expected: number, next: number): Promise<boolean>;
}
