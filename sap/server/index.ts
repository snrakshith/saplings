import { fileURLToPath } from 'node:url';
import { loadConfig } from './app/config.ts';
import { createApp } from './app/create-app.ts';
import { connectMongo } from './db/mongo.ts';

import { configureOidc, OidcService } from './identity/oidc.ts';

const config = loadConfig(process.env);
const { client, repositories } = await connectMongo(config.uri, config.database);
try {
  await repositories.transaction(() => repositories.identity.bootstrap(config.tenantId, config.email, config.password));
  const provider = await configureOidc(process.env);
  const oidc = provider ? new OidcService(client.db(config.database), provider, repositories.identity, repositories.transaction) : undefined;
  await oidc?.initialize();
  const app = createApp(repositories, fileURLToPath(new URL('../dist/', import.meta.url)), oidc);
  const server = app.listen(config.port, config.host, () => console.log('SAP listening on ' + config.host + ':' + config.port));
  let running: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (running) return;
    running = Promise.allSettled([repositories.scheduler.tick(repositories),repositories.business.events.tick(repositories),repositories.support.escalateOverdue(repositories),repositories.podiumProvisioning.jobs.tick(repositories),repositories.podiumDelivery.jobs.tick(repositories),repositories.notificationDelivery.tick(repositories),repositories.commerce.tick(repositories),repositories.commerce.tickBilling(repositories)]).then(results=>{if(results.some(r=>r.status==='rejected'))console.error('SAP scheduled work failed; will retry');}).catch(() => console.error('SAP scheduled work failed; will retry')).finally(() => { running = undefined; });
  }, 5000);
  timer.unref();
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    clearInterval(timer);
    const deadline = setTimeout(() => { server.closeAllConnections(); }, 5000);
    deadline.unref();
    server.close(async (error) => {
      clearTimeout(deadline);
      try { await running; await client.close(); } catch { process.exitCode = 1; }
      if (error) process.exitCode = 1;
    });
  };
  server.on('error', () => { process.exitCode = 1; stop(); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
} catch (error) {
  await client.close();
  throw error;
}
