import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'node:http';
import { openDurableProjectRuntime } from './durable-runtime.mjs';
import { startProjectTelemetry } from './telemetry.mjs';

async function main() {
  if (process.env.NODE_ENV !== 'production')
    throw new Error('Production launcher requires NODE_ENV=production');
  const component = process.argv[2] ?? 'api';
  if (!['api', 'worker'].includes(component)) throw new Error('Use api or worker');
  const modulePath = process.env.PROJECT_HOST_MODULE;
  if (!modulePath || !isAbsolute(modulePath))
    throw new Error('Absolute trusted host module path required');
  const host = await import(pathToFileURL(modulePath).href);
  if (typeof host.default !== 'function')
    throw new Error('Host module must export an async configuration factory');
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  const signals = startProjectTelemetry(component);
  let runtime;
  let workerHealth;
  let settings;
  try {
    settings = await host.default();
    runtime = await openDurableProjectRuntime({ ...settings, telemetry: signals.telemetry });
    if (stop.signal.aborted) return;
    if (component === 'api') {
      runtime.server.listen(3000, '0.0.0.0');
      await once(runtime.server, 'listening');
      if (!stop.signal.aborted) await once(stop.signal, 'abort');
    } else {
      let lastSuccess = 0;
      let cursors = {};
      let cleanup = {};
      const outcomes = signals.telemetry.meter.createCounter('project.worker.ticks');
      workerHealth = createServer((req, res) => {
        const ok =
          req.url === '/health' || (req.url === '/ready' && Date.now() - lastSuccess < 120000);
        res.writeHead(ok ? 200 : 503, {
          'content-type': 'application/json',
          'cache-control': 'no-store',
        });
        res.end(JSON.stringify({ status: ok ? 'ok' : 'unavailable' }));
      });
      workerHealth.listen(3001, '0.0.0.0');
      await once(workerHealth, 'listening');
      while (!stop.signal.aborted) {
        try {
          await signals.telemetry.withSpan('project.worker.tick', async () => {
            if (settings.externalDelivery) await runtime.deliveryTick();
            if (settings.recurringBilling) {
              const result = await runtime.billingTick(cursors, stop.signal);
              cursors = { scheduleAfter: result.scheduleAfter, attemptAfter: result.attemptAfter };
              if (result.errors) throw new Error('Billing tick requires attention');
            }
            cleanup = await runtime.cleanupBrowserState(cleanup);
          });
          lastSuccess = Date.now();
          outcomes.add(1, { outcome: 'success' });
        } catch {
          outcomes.add(1, { outcome: 'failed' });
          await signals.telemetry.log({ level: 'error', event: 'project.worker.tick.failed' });
        }
        await sleep(1000, undefined, { signal: stop.signal }).catch((error) => {
          if (!stop.signal.aborted) throw error;
        });
      }
    }
  } finally {
    if (workerHealth?.listening) await new Promise((resolve) => workerHealth.close(resolve));
    try {
      await runtime?.close();
    } finally {
      try {
        await settings?.close?.();
      } finally {
        await signals.close();
      }
    }
  }
}
main().catch(() => {
  console.error('Project runtime failed. Review sanitized deployment diagnostics.');
  process.exitCode = 1;
});
