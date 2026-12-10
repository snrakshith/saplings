import { createClient } from './client.js';
import type { StarterSession, StarterLogin } from './session-types.js';
import type { ClientOptions } from './types.js';
const path = '/api/starter/session';

function parseSession(raw: unknown): StarterSession {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid session');
  const { profile, signedIn, consent, canReadActivity, canOperate } = raw as Record<
    string,
    unknown
  >;
  if (
    (profile !== 'local' && profile !== 'durable') ||
    typeof signedIn !== 'boolean' ||
    typeof consent !== 'boolean' ||
    typeof canReadActivity !== 'boolean' ||
    typeof canOperate !== 'boolean'
  )
    throw new Error('Invalid session');
  return { profile, signedIn, consent, canReadActivity, canOperate };
}

/** Browser-facing session routes implemented by the Kingsman-backed Starter API. */
export function createStarterSessionClient(options: ClientOptions) {
  const client = createClient(options);
  return {
    read: (signal?: AbortSignal) =>
      client.request({ method: 'GET', path, parse: parseSession }, undefined, signal),
    change: (input: StarterLogin | { logout: true }, signal?: AbortSignal) =>
      client.request(
        {
          method: 'POST',
          path,
          body: (value) => value,
          parse: (raw) => {
            const expected = !('logout' in input);
            if (
              !raw ||
              typeof raw !== 'object' ||
              !('signedIn' in raw) ||
              raw.signedIn !== expected
            )
              throw new Error('Invalid session acknowledgement');
          },
        },
        input,
        signal,
      ),
  };
}
