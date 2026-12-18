import type { Middleware } from '../core/contracts.js';
import { json } from '../response/json.js';
import {
  boundedInteger,
  policyBudget,
  PolicyBudgetError,
  type PolicyBudgetOptions,
} from '../reliability/budget.js';

export interface HealthProbe {
  name: string;
  check(signal: AbortSignal): boolean | Promise<boolean>;
  timeoutMs?: number;
  /** Optional probes are diagnostics only and do not block readiness. */
  required?: boolean;
}
type ProbeState = 'unknown' | 'healthy' | 'unhealthy' | 'timeout' | 'busy';
export interface HealthOptions extends PolicyBudgetOptions {
  probes?: readonly HealthProbe[];
  isReady?: () => boolean;
}
/** Public health responses expose only status, never provider names, credentials, errors or timings.
 * Diagnostics snapshot is local/internal, not an HTTP endpoint.
 */
export function createHealthChecks(options: HealthOptions = {}) {
  const list = options.probes ?? [];
  if (
    list.length > 32 ||
    new Set(list.map((p) => p.name)).size !== list.length ||
    list.some((p) => !/^[a-z][a-z0-9._-]{0,63}$/.test(p.name) || typeof p.check !== 'function')
  )
    throw new TypeError('Invalid health probes');
  const probes = list.map((p) => ({
    name: p.name,
    check: p.check,
    required: p.required !== false,
    pending: false,
    state: 'unknown' as ProbeState,
    run: policyBudget({
      ...options,
      timeoutMs: boundedInteger(p.timeoutMs ?? options.timeoutMs ?? 1000, 30000, 'probe timeout'),
    }),
  }));
  const readyCheck = options.isReady;
  const hostReady = () => {
    try {
      return readyCheck === undefined || readyCheck() === true;
    } catch {
      return false;
    }
  };
  const probe = async (p: (typeof probes)[number]) => {
    if (p.pending) {
      p.state = 'busy';
      return false;
    }
    p.pending = true;
    try {
      const result = await p.run({}, 'health.probe', async (signal) => {
        try {
          return await p.check(signal);
        } finally {
          p.pending = false;
        }
      });
      p.state = result === true ? 'healthy' : 'unhealthy';
    } catch (error) {
      p.state = error instanceof PolicyBudgetError ? 'timeout' : 'unhealthy';
    }
    return p.state === 'healthy';
  };
  const liveness: Middleware = (_req, res) => json(res, 200, { status: 'alive' });
  const readiness: Middleware = async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!hostReady()) {
      json(res, 503, { status: 'not_ready' });
      return;
    }
    const result = await Promise.all(probes.map(probe));
    if (req.aborted || req.saplingSignal?.aborted || res.destroyed || res.writableEnded) return;
    const ready = hostReady() && result.every((ok, i) => ok || !probes[i].required);
    json(res, ready ? 200 : 503, { status: ready ? 'ready' : 'not_ready' });
  };
  return Object.freeze({
    liveness,
    readiness,
    health: readiness,
    diagnostics: () =>
      Object.freeze(
        probes.map((p) => Object.freeze({ name: p.name, state: p.state, required: p.required })),
      ),
  });
}
