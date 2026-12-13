import { MongoClient } from 'mongodb';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.mjs';

const { SAP_MONGO_URI, SAP_MONGO_DB = 'sap', SAP_OPERATOR_TOKEN, SAP_HOST = '127.0.0.1', SAP_PORT = '5080' } = process.env;
if (!SAP_MONGO_URI || !SAP_OPERATOR_TOKEN || SAP_OPERATOR_TOKEN.length < 32) throw new Error('Configure MongoDB and a strong SAP_OPERATOR_TOKEN');
const port = Number(SAP_PORT);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SAP_PORT');
const client = new MongoClient(SAP_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const app = await createApp(client.db(SAP_MONGO_DB), SAP_OPERATOR_TOKEN, fileURLToPath(new URL('../dist/', import.meta.url)));
  const server = app.listen(port, SAP_HOST, () => console.log('SAP listening on ' + SAP_HOST + ':' + port));
  server.on('error', async () => { await client.close(); process.exitCode = 1; });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    server.close(async () => { await client.close(); });
  });
} catch (error) {
  await client.close();
  throw error;
}
