import type { Middleware } from '../core/contracts.js';
import {
  createMiddlewarePipeline,
  type MiddlewareStep,
  type MiddlewareMode,
} from '../core/pipeline.js';
import { requestContext } from '../context/request-context.js';
import { noStore } from '../security/browser.js';
import { requestDeadline } from '../reliability/timeout.js';
import { requireVerifiedAuth } from '../auth/policies.js';

type Base = {
  boundary: Middleware;
  admission: Middleware;
  deadlineMs: number;
  handler: Middleware;
  parse?: Middleware;
  validate?: Middleware;
};
type Protected = Base & { authenticate: Middleware; authorize: Middleware; rawBody?: Middleware };
type Webhook = Base & { rawBody: Middleware; verify: Middleware };
function checked(values: unknown[]): void {
  if (values.some((v) => typeof v !== 'function'))
    throw new TypeError('Profile requires real host middleware');
}
function compile(
  options: Base,
  mode: MiddlewareMode,
  identity?: Middleware,
  authorization?: Middleware,
  raw?: Middleware,
): Middleware {
  checked([options.boundary, options.admission, options.handler]);
  const steps: MiddlewareStep[] = [
    { name: 'context', phase: 'context', middleware: requestContext() },
    { name: 'no-store', phase: 'boundary', middleware: noStore() },
    { name: 'deadline', phase: 'boundary', middleware: requestDeadline(options.deadlineMs) },
    { name: 'boundary', phase: 'boundary', middleware: options.boundary },
    { name: 'admission', phase: 'boundary', middleware: options.admission },
  ];
  if (raw) steps.push({ name: 'raw', phase: 'rawBody', middleware: raw });
  if (identity) steps.push({ name: 'identity', phase: 'authentication', middleware: identity });
  if (mode === 'protected' || mode === 'gateway')
    steps.push({
      name: 'verified-principal',
      phase: 'authentication',
      middleware: requireVerifiedAuth(),
      requires: ['identity'],
    });
  if (options.parse) steps.push({ name: 'parse', phase: 'parsing', middleware: options.parse });
  if (options.validate)
    steps.push({ name: 'validate', phase: 'validation', middleware: options.validate });
  if (authorization)
    steps.push({
      name: 'authorization',
      phase: 'authorization',
      middleware: authorization,
      requires: ['identity'],
    });
  steps.push({ name: 'handler', phase: 'execution', middleware: options.handler });
  return createMiddlewarePipeline({ mode, steps });
}
/** Profiles are opt-in compositions, not implementations of host identity, admission or authorization. */
export const publicApiProfile = (options: Base) => compile(options, 'public');
export const machineApiProfile = (options: Protected) => {
  checked([options.authenticate, options.authorize]);
  return compile(options, 'protected', options.authenticate, options.authorize, options.rawBody);
};
export const adminApiProfile = machineApiProfile;
export const gatewayApiProfile = (options: Protected & { rawBody: Middleware }) => {
  checked([options.authenticate, options.authorize, options.rawBody]);
  return compile(options, 'gateway', options.authenticate, options.authorize, options.rawBody);
};
export const webhookProfile = (options: Webhook) => {
  checked([options.rawBody, options.verify]);
  return compile(options, 'webhook', options.verify, undefined, options.rawBody);
};
/** Authorize BEFORE consuming uploads; upload parser/scan and storage handler stay in execution. */
export function uploadProfile(
  options: Omit<Protected, 'parse' | 'rawBody' | 'validate'> & { upload: Middleware },
): Middleware {
  checked([options.authenticate, options.authorize, options.upload, options.handler]);
  const { upload, handler } = options;
  return machineApiProfile({
    ...options,
    handler: createMiddlewarePipeline({
      mode: 'public',
      steps: [
        { name: 'upload', phase: 'execution', middleware: upload },
        { name: 'store', phase: 'execution', middleware: handler },
      ],
    }),
  });
}
