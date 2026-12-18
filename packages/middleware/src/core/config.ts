import type { Middleware, MiddlewareConfig } from './contracts.js';
import { correlationId } from '../context/correlation.js';
import { instrumentRequest, requestLogger } from '../telemetry/request-logger.js';
import { requestTimeout } from '../reliability/timeout.js';

export function createMiddleware(config: MiddlewareConfig = {}): Middleware[] {
  const result: Middleware[] = [];
  if (config.correlationId !== false) result.push(correlationId());
  if (config.instrumentation) result.push(instrumentRequest(config.instrumentation));
  if (config.requestLogging) {
    if (!config.log) throw Error('requestLogging requires log callback');
    result.push(requestLogger(config.log));
  }
  if (config.timeoutMs !== undefined) result.push(requestTimeout(config.timeoutMs));
  return result;
}
