import type { ConsoleAuditEvent } from '../../../contracts.js';
import type {
  AuditRepository,
  AuditInput,
  AuditDeliveryRepository,
} from '../../audit-repository.js';
import { pgTransaction, type PgPool } from '../../postgres-repository.js';
const cols =
  'id,at,actor,method,action,project,tenant,environment,status,request_id AS "requestId"';
const key = /^[a-zA-Z0-9_.:@-]{1,200}$/;
const cursor = (v: unknown) => {
  const n = Number(v);
  if (v === null || v === undefined || !Number.isSafeInteger(n) || n < 0)
    throw Error('Invalid audit cursor');
  return n;
};
const destination = (v: string) => {
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(v)) throw Error('Invalid audit destination');
  return v;
};
function decode(r: Record<string, unknown>): ConsoleAuditEvent {
  return { ...r, id: cursor(r.id) } as unknown as ConsoleAuditEvent;
}
/** The transactional singleton counter serializes sequence allocation and commit.
 * Unlike a bigserial allocated outside commit order, a delayed writer cannot
 * publish a lower ID after the delivery cursor has already passed it. */
export function postgresAuditRepository(
  pool: PgPool,
  clock = () => new Date().toISOString(),
): AuditRepository & AuditDeliveryRepository {
  return {
    async appendConsoleAudit(e: AuditInput) {
      if (
        !key.test(e.actor) ||
        !key.test(e.action) ||
        !key.test(e.requestId) ||
        !['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(e.method) ||
        [e.project, e.tenant, e.environment].some(
          (v) => v !== null && (typeof v !== 'string' || !key.test(v)),
        ) ||
        (e.status !== null && (!Number.isSafeInteger(e.status) || e.status < 100 || e.status > 599))
      )
        throw Error('Invalid audit event');
      const at = clock();
      if (new Date(at).toISOString() !== at) throw Error('Invalid audit timestamp');
      await pgTransaction(pool, async (c) => {
        const result = await c.query(
          'UPDATE console_pg_audit_sequence SET last_id=last_id+1 WHERE singleton=true RETURNING last_id',
        );
        if (result.rowCount !== 1) throw Error('Audit sequence unavailable');
        const id = cursor(result.rows[0]?.last_id);
        await c.query(
          'INSERT INTO console_pg_audit(id,at,actor,method,action,project,tenant,environment,status,request_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [
            id,
            at,
            e.actor,
            e.method,
            e.action,
            e.project,
            e.tenant,
            e.environment,
            e.status,
            e.requestId,
          ],
        );
      });
    },
    async consoleAudit(filters = {}) {
      const predicates: string[] = [],
        values: unknown[] = [];
      for (const field of ['actor', 'project', 'tenant', 'environment', 'action', 'requestId'] as const) {
        const v = filters[field];
        if (v !== undefined) {
          if (!key.test(v)) throw Error('Invalid audit filter');
          values.push(v);
          predicates.push((field === 'requestId' ? 'request_id' : field) + '=
        }
      }
      if (filters.status === 'intent') predicates.push('status IS NULL');
      else if (filters.status !== undefined) {
        if (!Number.isSafeInteger(filters.status) || filters.status < 100 || filters.status > 599)
          throw Error('Invalid audit status');
        values.push(filters.status);
        predicates.push('status=
        values.push(cursor(filters.before));
        predicates.push('id<$' + values.length);
      }
      return (
        await pool.query(
          'SELECT ' +
            cols +
            ' FROM console_pg_audit' +
            (predicates.length ? ' WHERE ' + predicates.join(' AND ') : '') +
            ' ORDER BY id DESC LIMIT 200',
          values,
        )
      ).rows.map(decode);
    },
    async checkpoint(name) {
      destination(name);
      await pool.query(
        'INSERT INTO console_pg_audit_delivery(destination,cursor) VALUES($1,0) ON CONFLICT DO NOTHING',
        [name],
      );
      const r = (
        await pool.query('SELECT cursor FROM console_pg_audit_delivery WHERE destination=$1', [
          name,
        ])
      ).rows[0];
      return cursor(r?.cursor);
    },
    async batch(after, limit) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
        throw Error('Invalid audit batch limit');
      return (
        await pool.query(
          'SELECT ' + cols + ' FROM console_pg_audit WHERE id>$1 ORDER BY id LIMIT $2',
          [cursor(after), limit],
        )
      ).rows.map(decode);
    },
    async advance(name, expected, next) {
      destination(name);
      cursor(expected);
      cursor(next);
      if (next !== expected + 1) throw Error('Audit checkpoint must be contiguous');
      return (
        (
          await pool.query(
            'UPDATE console_pg_audit_delivery SET cursor=$3 WHERE destination=$1 AND cursor=$2 AND EXISTS(SELECT 1 FROM console_pg_audit WHERE id=$3)',
            [name, expected, next],
          )
        ).rowCount === 1
      );
    },
  };
}
 + values.length);
        }
      }
      if (filters.before !== undefined) {
        values.push(cursor(filters.before));
        predicates.push('id<$' + values.length);
      }
      return (
        await pool.query(
          'SELECT ' +
            cols +
            ' FROM console_pg_audit' +
            (predicates.length ? ' WHERE ' + predicates.join(' AND ') : '') +
            ' ORDER BY id DESC LIMIT 200',
          values,
        )
      ).rows.map(decode);
    },
    async checkpoint(name) {
      destination(name);
      await pool.query(
        'INSERT INTO console_pg_audit_delivery(destination,cursor) VALUES($1,0) ON CONFLICT DO NOTHING',
        [name],
      );
      const r = (
        await pool.query('SELECT cursor FROM console_pg_audit_delivery WHERE destination=$1', [
          name,
        ])
      ).rows[0];
      return cursor(r?.cursor);
    },
    async batch(after, limit) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
        throw Error('Invalid audit batch limit');
      return (
        await pool.query(
          'SELECT ' + cols + ' FROM console_pg_audit WHERE id>$1 ORDER BY id LIMIT $2',
          [cursor(after), limit],
        )
      ).rows.map(decode);
    },
    async advance(name, expected, next) {
      destination(name);
      cursor(expected);
      cursor(next);
      if (next !== expected + 1) throw Error('Audit checkpoint must be contiguous');
      return (
        (
          await pool.query(
            'UPDATE console_pg_audit_delivery SET cursor=$3 WHERE destination=$1 AND cursor=$2 AND EXISTS(SELECT 1 FROM console_pg_audit WHERE id=$3)',
            [name, expected, next],
          )
        ).rowCount === 1
      );
    },
  };
}
 + values.length);
      }
      if (filters.before !== undefined) {
        values.push(cursor(filters.before));
        predicates.push('id<$' + values.length);
      }
      return (
        await pool.query(
          'SELECT ' +
            cols +
            ' FROM console_pg_audit' +
            (predicates.length ? ' WHERE ' + predicates.join(' AND ') : '') +
            ' ORDER BY id DESC LIMIT 200',
          values,
        )
      ).rows.map(decode);
    },
    async checkpoint(name) {
      destination(name);
      await pool.query(
        'INSERT INTO console_pg_audit_delivery(destination,cursor) VALUES($1,0) ON CONFLICT DO NOTHING',
        [name],
      );
      const r = (
        await pool.query('SELECT cursor FROM console_pg_audit_delivery WHERE destination=$1', [
          name,
        ])
      ).rows[0];
      return cursor(r?.cursor);
    },
    async batch(after, limit) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
        throw Error('Invalid audit batch limit');
      return (
        await pool.query(
          'SELECT ' + cols + ' FROM console_pg_audit WHERE id>$1 ORDER BY id LIMIT $2',
          [cursor(after), limit],
        )
      ).rows.map(decode);
    },
    async advance(name, expected, next) {
      destination(name);
      cursor(expected);
      cursor(next);
      if (next !== expected + 1) throw Error('Audit checkpoint must be contiguous');
      return (
        (
          await pool.query(
            'UPDATE console_pg_audit_delivery SET cursor=$3 WHERE destination=$1 AND cursor=$2 AND EXISTS(SELECT 1 FROM console_pg_audit WHERE id=$3)',
            [name, expected, next],
          )
        ).rowCount === 1
      );
    },
  };
}
 + values.length);
        }
      }
      if (filters.before !== undefined) {
        values.push(cursor(filters.before));
        predicates.push('id<$' + values.length);
      }
      return (
        await pool.query(
          'SELECT ' +
            cols +
            ' FROM console_pg_audit' +
            (predicates.length ? ' WHERE ' + predicates.join(' AND ') : '') +
            ' ORDER BY id DESC LIMIT 200',
          values,
        )
      ).rows.map(decode);
    },
    async checkpoint(name) {
      destination(name);
      await pool.query(
        'INSERT INTO console_pg_audit_delivery(destination,cursor) VALUES($1,0) ON CONFLICT DO NOTHING',
        [name],
      );
      const r = (
        await pool.query('SELECT cursor FROM console_pg_audit_delivery WHERE destination=$1', [
          name,
        ])
      ).rows[0];
      return cursor(r?.cursor);
    },
    async batch(after, limit) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 50)
        throw Error('Invalid audit batch limit');
      return (
        await pool.query(
          'SELECT ' + cols + ' FROM console_pg_audit WHERE id>$1 ORDER BY id LIMIT $2',
          [cursor(after), limit],
        )
      ).rows.map(decode);
    },
    async advance(name, expected, next) {
      destination(name);
      cursor(expected);
      cursor(next);
      if (next !== expected + 1) throw Error('Audit checkpoint must be contiguous');
      return (
        (
          await pool.query(
            'UPDATE console_pg_audit_delivery SET cursor=$3 WHERE destination=$1 AND cursor=$2 AND EXISTS(SELECT 1 FROM console_pg_audit WHERE id=$3)',
            [name, expected, next],
          )
        ).rowCount === 1
      );
    },
  };
}
