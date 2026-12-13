export interface ServerConfig {
  uri: string;
  database: string;
  token: string;
  host: string;
  port: number;
}
export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const uri = env.SAP_MONGO_URI;
  const token = env.SAP_OPERATOR_TOKEN;
  const database = env.SAP_MONGO_DB ?? 'sap';
  const host = env.SAP_HOST ?? '127.0.0.1';
  const port = Number(env.SAP_PORT ?? '5080');
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) throw new Error('Configure SAP_MONGO_URI');
  if (!token || token.length < 32 || /\s/.test(token)) throw new Error('Configure a strong SAP_OPERATOR_TOKEN');
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(database)) throw new Error('Invalid SAP_MONGO_DB');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SAP_PORT');
  // The single-operator preview has no production identity or tenant controls yet.
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) || env.NODE_ENV === 'production') {
    throw new Error('SAP preview is restricted to local development until shared identity is implemented');
  }
  return { uri, database, token, host, port };
}
