import { useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { createOfflineQueue, type OfflineOperation } from '@saplings/sdk/offline';
import { createSecureQueueStore, type Task } from '../secure-queue.mjs';
import {
  createMobileClient,
  MobileRequestError,
  validateSession,
  validateRecords,
  validatePush,
  type SessionIdentity,
  type MobileRecord,
} from '../runtime.mjs';
import { apiOrigin, demoEnabled } from './config';
import { secureStorage } from './native-storage';
import { createScopedConfigReader } from '@saplings/uikit/remote-config/browser';

const call = createMobileClient({ origin: apiOrigin, allowLocal: demoEnabled });
type MobileConfig = { taskCapture: boolean; simulatedPush: boolean };
const fallback: MobileConfig = { taskCapture: false, simulatedPush: false };
function parseConfig(value: unknown): MobileConfig {
  const config = value as Partial<MobileConfig> | null;
  if (typeof config?.taskCapture !== 'boolean' || typeof config.simulatedPush !== 'boolean')
    throw new Error('Invalid mobile config');
  return { taskCapture: config.taskCapture, simulatedPush: config.simulatedPush };
}
type Connection = SessionIdentity & {
  configReader: ReturnType<typeof createScopedConfigReader<MobileConfig>>;
  token: string;
  store: ReturnType<typeof createSecureQueueStore>;
  queue: ReturnType<typeof createOfflineQueue<Task>>;
  deviceId: string;
};

export function useWorkspace() {
  const [session, setSession] = useState<Connection | null>(null);
  const [config, setConfig] = useState<MobileConfig>(fallback);
  const [records, setRecords] = useState<MobileRecord[]>([]);
  const [queued, setQueued] = useState<readonly OfflineOperation<Task>[]>([]);
  const [inbox, setInbox] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);
  const operation = useRef<string | null>(null);

  function clear() {
    session?.configReader.reset();
    setConfig(fallback);
    setSession(null);
    setRecords([]);
    setQueued([]);
    setInbox([]);
    operation.current = null;
  }

  async function run(action: () => Promise<void>) {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      return true;
    } catch (cause) {
      setError(
        cause instanceof MobileRequestError ? cause.message : 'Action failed. Please retry.',
      );
      if (cause instanceof MobileRequestError && cause.code === 'session') clear();
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const signIn = (token: string) =>
    run(async () => {
      if (!demoEnabled || !/^[A-Za-z0-9_-]{32,256}$/.test(token))
        throw new MobileRequestError('configuration', 'Local demo sign-in is debug-only.');
      const identity = validateSession(
        await call(token, undefined, undefined, undefined, '/api/session'),
        await call(token, undefined, undefined, undefined, '/api/schema'),
      );
      const scope = encodeURIComponent(
        JSON.stringify([apiOrigin, identity.tenantId, identity.actorId]),
      );
      const store = createSecureQueueStore(secureStorage, 'saplings.queue.' + scope);
      const queue = createOfflineQueue<Task>(store, async (item, signal) => {
        await call(token, item.payload, item.id, signal);
      });
      const deviceKey = 'saplings.device.' + scope;
      let deviceId = await secureStorage.getItemAsync(deviceKey);
      if (!deviceId) {
        deviceId = uuid();
        await secureStorage.setItemAsync(deviceKey, deviceId);
      }
      const configReader = createScopedConfigReader({
        fallback,
        parse: parseConfig,
        load: () => call(token, undefined, undefined, undefined, '/api/mobile-config'),
      });
      setConfig(await configReader.read());
      const pending = await store.list();
      setQueued(pending);
      setSession({ ...identity, token, store, queue, deviceId, configReader });
    });

  const signOut = () => {
    if (locked.current) return;
    clear();
    setError('');
  };

  const addTask = (task: string) =>
    run(async () => {
      if (!session?.canWrite || !config.taskCapture || !task.trim() || task.trim().length > 100)
        throw new MobileRequestError('permission', 'Enter a valid task with write access.');
      await session.queue.enqueue({ id: uuid(), payload: { task: task.trim(), minutes: 15 } });
      setQueued(await session.store.list());
    });

  const sync = () =>
    run(async () => {
      if (!session) return;
      const nextConfig = await session.configReader.read(true);
      setConfig(nextConfig);
      if (session.canWrite && nextConfig.taskCapture) {
        const result = await session.queue.flush();
        setQueued(await session.store.list());
        if (result.error instanceof MobileRequestError) throw result.error;
        if (result.stopped !== 'empty')
          throw new MobileRequestError('network', 'Pending tasks retained. Try again.');
      }
      setRecords(validateRecords(await call(session.token)));
    });

  const discard = () =>
    run(async () => {
      if (!session) return;
      await session.store.clear();
      setQueued([]);
    });

  const push = (action: 'register' | 'test' | 'revoke') =>
    run(async () => {
      if (!session?.canWrite || !config.simulatedPush) return;
      if (action === 'test' && !operation.current) operation.current = uuid();
      const status = validatePush(
        await call(
          session.token,
          {
            action,
            deviceId: session.deviceId,
            ...(action === 'test' ? { operationId: operation.current } : {}),
          },
          undefined,
          undefined,
          '/api/push',
        ),
      );
      if (action === 'test') operation.current = null;
      setInbox((items) => [status, ...items].slice(0, 30));
    });

  return {
    session,
    config,
    records,
    queued,
    inbox,
    busy,
    error,
    signIn,
    signOut,
    addTask,
    sync,
    discard,
    push,
  };
}
