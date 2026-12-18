import type { Middleware, Request, Response } from './contracts.js';
import { composeMiddleware } from './compose.js';

export type MiddlewarePhase =
  | 'context'
  | 'boundary'
  | 'rawBody'
  | 'authentication'
  | 'parsing'
  | 'validation'
  | 'authorization'
  | 'execution';

export type MiddlewareMode = 'public' | 'protected' | 'gateway' | 'webhook';

export interface MiddlewareStep<R extends Request = Request, S extends Response = Response> {
  name: string;
  phase: MiddlewarePhase;
  middleware: Middleware<R, S>;
  /** Every named prerequisite must already appear earlier in the chain. */
  requires?: readonly string[];
}

export interface MiddlewarePipelineConfig<
  R extends Request = Request,
  S extends Response = Response,
> {
  mode: MiddlewareMode;
  steps: readonly MiddlewareStep<R, S>[];
}

const phases: readonly MiddlewarePhase[] = [
  'context',
  'boundary',
  'rawBody',
  'authentication',
  'parsing',
  'validation',
  'authorization',
  'execution',
];

const requiredPhases: Record<MiddlewareMode, readonly MiddlewarePhase[]> = {
  public: [],
  protected: ['authentication', 'authorization'],
  gateway: ['rawBody', 'authentication', 'authorization'],
  webhook: ['rawBody', 'authentication'],
};

/**
 * Validate declared phase order and prerequisites at construction time.
 * These declarations do not prove trusted authentication, raw capture or resource
 * authorization: real implementations must be supplied and tested by the host.
 */
export function createMiddlewarePipeline<
  R extends Request = Request,
  S extends Response = Response,
>(config: MiddlewarePipelineConfig<R, S>): Middleware<R, S> {
  if (!config || !Object.hasOwn(requiredPhases, config.mode))
    throw new TypeError('Explicit middleware pipeline mode required');
  if (!Array.isArray(config.steps) || !config.steps.length)
    throw new TypeError('Middleware pipeline must contain at least one step');

  const seen = new Set<string>();
  const present = new Set<MiddlewarePhase>();
  const chain: Middleware<R, S>[] = [];
  let last = -1;
  for (const step of config.steps) {
    if (!step || typeof step.name !== 'string' || !/^[\w.:-]{1,100}$/.test(step.name))
      throw new TypeError('Invalid middleware step name');
    if (seen.has(step.name)) throw new Error('Duplicate middleware step: ' + step.name);
    const phase = phases.indexOf(step.phase);
    if (phase < 0 || phase < last) throw new Error('Invalid middleware phase order: ' + step.name);
    if (typeof step.middleware !== 'function')
      throw new TypeError('Middleware step requires a function: ' + step.name);
    if (
      step.requires !== undefined &&
      (!Array.isArray(step.requires) ||
        step.requires.some((name: unknown) => typeof name !== 'string' || !seen.has(name)))
    )
      throw new Error('Missing or out-of-order middleware prerequisite: ' + step.name);
    seen.add(step.name);
    present.add(step.phase);
    chain.push(step.middleware);
    last = phase;
  }
  for (const phase of requiredPhases[config.mode]) {
    if (!present.has(phase)) throw new Error('Missing required middleware phase: ' + phase);
  }
  if (present.has('authorization') && !present.has('authentication'))
    throw new Error('Authorization requires declared authentication');
  return composeMiddleware<R, S>(...chain);
}
