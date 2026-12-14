import { isIP } from 'node:net';
type Environment = Readonly<Record<string, string | undefined>>;
export function sharedHostingConfig(env: Environment) {
  const bind = env.SAPLINGS_CONSOLE_BIND ?? '127.0.0.1';
  if (bind === '127.0.0.1') return { mode: 'local', bind };
  if (env.SAPLINGS_CONSOLE_SHARED_HOSTING !== '1')
    throw Error('Remote bind requires explicit shared-hosting opt-in.');
  if (!isIP(bind)) throw Error('Invalid shared bind address.');
  const origin = new URL(env.SAPLINGS_CONSOLE_PUBLIC_ORIGIN ?? '');
  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    origin.search ||
    origin.hash ||
    origin.pathname !== '/' ||
    !origin.hostname
  )
    throw Error('Shared hosting requires exact HTTPS origin.');
  if (
    !env.SAPLINGS_CONSOLE_TOKEN ||
    env.SAPLINGS_CONSOLE_TOKEN.length < 32 ||
    !env.SAPLINGS_CONSOLE_ENTERPRISE ||
    !env.SAPLINGS_CONSOLE_ENTERPRISE_CLIENT_SECRET ||
    !env.SAPLINGS_CONSOLE_TLS_CERT ||
    !env.SAPLINGS_CONSOLE_TLS_KEY ||
    (!env.SAPLINGS_CONSOLE_SESSION_KEYRING &&
      !/^[a-fA-F0-9]{64}$/.test(env.SAPLINGS_CONSOLE_SESSION_KEY ?? ''))
  )
    throw Error(
      'Shared hosting requires explicit credentials, identity provider, TLS and durable session encryption.',
    );
  return { mode: 'shared', bind, origin: origin.origin };
}
