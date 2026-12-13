import { fileURLToPath } from 'node:url';
import { loadConfig } from './app/config.ts';
import { createApp } from './app/create-app.ts';
import { connectMongo } from './db/mongo.ts';

const config = loadConfig(process.env);
const { client, repositories } = await connectMongo(config.uri, config.database);
try {
  await repositories.transaction(() => repositories.identity.bootstrap(config.tenantId, config.email, config.password));
  const app = createApp(repositories, fileURLToPath(new URL('../dist/', import.meta.url)));
  const server = app.listen(config.port, config.host, () => console.log('SAP listening on ' + config.host + ':' + config.port));
  let closing = false;
  const stop = () => {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => { server.closeAllConnections(); }, 5000);
    deadline.unref();
    server.close(async (error) => {
      clearTimeout(deadline);
      try { await client.close(); } catch { process.exitCode = 1; }
      if (error) process.exitCode = 1;
    });
  };
  server.on('error', () => { process.exitCode = 1; stop(); });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
} catch (error) {
  await client.close();
  throw error;
}
