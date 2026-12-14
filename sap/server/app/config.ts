import { validEmail, validPassword } from '../../shared/identity.ts';
import { validName } from '../../shared/validation.ts';

export interface ServerConfig {
  uri: string;
  database: string;
  tenantId: string;
  email: string;
  password: string;
  host: string;
  port: number;
}
export function loadConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const uri = env.SAP_MONGO_URI;
  const tenantId = env.SAP_BOOTSTRAP_TENANT ?? 'local';
  const email = env.SAP_BOOTSTRAP_EMAIL;
  const password = env.SAP_BOOTSTRAP_PASSWORD;
  const database = env.SAP_MONGO_DB ?? 'sap';
  const host = env.SAP_HOST ?? '127.0.0.1';
  const port = Number(env.SAP_PORT ?? '5080');
  if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri)) throw new Error('Configure SAP_MONGO_URI');
  if (!validName(tenantId) || !validEmail(email) || !validPassword(password)) throw new Error('Configure SAP_BOOTSTRAP_TENANT, EMAIL and PASSWORD (12–128 characters)');
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(database)) throw new Error('Invalid SAP_MONGO_DB');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SAP_PORT');
  // The single-operator preview has no production identity or tenant controls yet.
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) || env.NODE_ENV === 'production') {
    throw new Error('SAP preview is restricted to local development until shared identity is implemented');
  }
  return { uri, database, tenantId, email, password, host, port };
}
