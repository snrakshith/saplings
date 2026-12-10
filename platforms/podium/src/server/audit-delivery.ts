import { DatabaseSync } from 'node:sqlite';
import type { ConsoleAuditEvent } from '../contracts.js';

/** The receiver must atomically deduplicate eventId and acknowledge only durable append. */
export interface AuditSink {
  append(eventId: string, event: Readonly<ConsoleAuditEvent>): Promise<void>;
}

export function httpsAuditSink(endpoint: string, token: string, send = fetch): AuditSink {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !token)
    throw Error('Invalid audit sink configuration');
  return {
    async append(eventId, event) {
      const response = await send(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
        headers: {
          authorization: 'Bearer ' + token,
          'content-type': 'application/json',
          'idempotency-key': eventId,
        },
        body: JSON.stringify(event),
      });
      await response.body?.cancel();
      if (!response.ok) throw Error('Audit sink did not acknowledge append');
    },
  };
}

/** Local audit is authoritative; checkpoint advances only after acknowledgement.
 * Multiple workers can retry the same event, so receiver-side idempotency is mandatory.
 */
export function auditDelivery(db: DatabaseSync, sink: AuditSink, destination: string) {
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(destination)) throw Error('Invalid audit destination');
  db.exec(
    'PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS console_audit_delivery (destination TEXT PRIMARY KEY, cursor INTEGER NOT NULL) STRICT',
  );
  db.prepare('INSERT OR IGNORE INTO console_audit_delivery VALUES (?,0)').run(destination);
  let running = false;
  return {
    async flush() {
      if (running) return 0;
      running = true;
      let delivered = 0;
      try {
        const { cursor } = db
          .prepare('SELECT cursor FROM console_audit_delivery WHERE destination=?')
          .get(destination) as { cursor: number };
        const events = db
          .prepare(
            'SELECT id, at, actor, method, action, project, tenant, environment, status, request_id AS requestId FROM console_audit WHERE id>? ORDER BY id LIMIT 50',
          )
          .all(cursor) as unknown as ConsoleAuditEvent[];
        for (const event of events) {
          await sink.append(
            event.requestId + ':' + (event.status === null ? 'intent' : 'outcome'),
            Object.freeze(event),
          );
          db.prepare(
            'UPDATE console_audit_delivery SET cursor=max(cursor,?) WHERE destination=?',
          ).run(event.id, destination);
          delivered++;
        }
        return delivered;
      } finally {
        running = false;
      }
    },
  };
}

/** Deterministic fixture, including loss of acknowledgement after durable append. */
export function mockAuditSink() {
  const events = new Map<string, string>();
  let fail: 'before' | 'after' | undefined;
  const sink: AuditSink = {
    async append(id, event) {
      const failure = fail;
      fail = undefined;
      if (failure === 'before') throw Error('Fixture unavailable');
      const body = JSON.stringify(event);
      if (events.has(id) && events.get(id) !== body) throw Error('Conflicting duplicate');
      events.set(id, body);
      if (failure === 'after') throw Error('Fixture acknowledgement lost');
    },
  };
  return {
    sink,
    events,
    failNext(mode: 'before' | 'after') {
      fail = mode;
    },
  };
}

/** Backend-neutral ordered audit delivery. A lost acknowledgement or concurrent
 * dispatcher is reconciled by retrying the same sink idempotency key. */
export function durableAuditDelivery(
  repository: import('./audit-repository.js').AuditDeliveryRepository,
  sink: AuditSink,
  destination: string,
) {
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(destination)) throw Error('Invalid audit destination');
  let running = false;
  return {
    async flush() {
      if (running) return 0;
      running = true;
      try {
        let position = await repository.checkpoint(destination),
          delivered = 0;
        for (const event of await repository.batch(position, 50)) {
          if (event.id !== position + 1) throw Error('Audit sequence gap; reconciliation required');
          await sink.append(
            event.requestId + ':' + (event.status === null ? 'intent' : 'outcome'),
            Object.freeze(event),
          );
          if (!(await repository.advance(destination, position, event.id))) break;
          position = event.id;
          delivered++;
        }
        return delivered;
      } finally {
        running = false;
      }
    },
  };
}
