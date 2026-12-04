import React, { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Button,
  ScrollView,
  Text,
  TextInput,
  View,
  useColorScheme,
} from 'react-native';
import { randomUUID, digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createOfflineQueue, type OfflineOperation } from '@saplings/offline';
import { createSecureQueueStore } from './secure-queue.mjs';
import {
  createMobileClient,
  MobileRequestError,
  validateSession,
  validateRecords,
  validatePush,
  type SessionIdentity,
  type MobileRecord,
} from './runtime.mjs';
import type { Task } from './secure-queue.mjs';
import { dashboardProfile } from '../../packages/domain/dashboard-profile.mjs';
import { dashboardMetrics, type DashboardProfile } from '../../packages/domain/dashboard.mjs';

const origin = process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:3000';
const call = createMobileClient({ origin, allowLocal: typeof __DEV__ !== 'undefined' && __DEV__ });

type Connection = SessionIdentity & {
  token: string;
  deviceId: string;
  store: ReturnType<typeof createSecureQueueStore>;
  queue: ReturnType<typeof createOfflineQueue<Task>>;
};

export default function Workspace() {
  const dark = useColorScheme() === 'dark';
  const foreground = dark ? '#f1f5f9' : '#172033';
  const surface = dark ? '#111827' : '#f8fafc';
  const textStyle = { color: foreground };
  const inputStyle = {
    color: foreground,
    borderColor: dark ? '#94a3b8' : '#64748b',
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    minHeight: 48,
  };
  const running = useRef(false);
  const [token, setToken] = useState('');
  const [connection, setConnection] = useState<Connection | null>(null);
  const [task, setTask] = useState('');
  const [records, setRecords] = useState<MobileRecord[]>([]);
  const [queued, setQueued] = useState<readonly OfflineOperation<Task>[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState('');
  const pushOperation = useRef<string | null>(null);
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Action failed. Please retry.');
      if (cause instanceof MobileRequestError && cause.code === 'session') {
        setToken('');
        setConnection(null);
        setRecords([]);
        setQueued([]);
        setTask('');
        setPushStatus('');
        pushOperation.current = null;
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function connect() {
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw Error('Enter your local reference token');
    const session = await call(token, undefined, undefined, undefined, '/api/session');
    const schema = await call(token, undefined, undefined, undefined, '/api/schema');
    const identity = validateSession(session, schema);
    const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, origin + ':' + token);
    const store = createSecureQueueStore(SecureStore, 'saplings.queue.' + digest);
    const queue = createOfflineQueue<Task>(store, async (operation, signal) => {
      await call(token, operation.payload, operation.id, signal);
    });
    setQueued(await store.list());
    const deviceKey = 'saplings.mock-device.' + digest;
    let deviceId = await SecureStore.getItemAsync(deviceKey);
    if (!deviceId) {
      deviceId = randomUUID();
      await SecureStore.setItemAsync(deviceKey, deviceId);
    }
    setConnection({ store, queue, token, deviceId, ...identity });
    setToken('');
  }
  async function sync() {
    if (!connection) return;
    if (connection.canWrite) {
      const result = await connection.queue.flush();
      setQueued(await connection.store.list());
      if (result.error instanceof MobileRequestError && result.error.code === 'session')
        throw result.error;
      if (result.stopped !== 'empty') throw Error('Pending tasks retained. Retry when connected.');
    }
    setRecords(validateRecords(await call(connection.token)));
  }
  async function simulatePush(action: 'register' | 'test' | 'revoke') {
    if (!connection || !connection.canWrite) return;
    if (action === 'test' && !pushOperation.current) pushOperation.current = randomUUID();
    const result = await call(
      connection.token,
      {
        action,
        deviceId: connection.deviceId,
        ...(action === 'test' && { operationId: pushOperation.current }),
      },
      undefined,
      undefined,
      '/api/push',
    );
    pushOperation.current = null;
    setPushStatus(validatePush(result));
  }
  return (
    <ScrollView
      style={{ backgroundColor: surface }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 28, paddingTop: 64, gap: 12 }}
    >
      <Text style={{ fontSize: 26, fontWeight: 'bold', color: foreground }}>
        {dashboardProfile.title}
      </Text>
      <Text style={textStyle}>Local reference · Android and iOS · encrypted offline outbox</Text>
      {busy ? <ActivityIndicator accessibilityLabel="Working" /> : null}
      {!connection ? (
        <>
          <TextInput
            accessibilityLabel="Access token"
            style={inputStyle}
            placeholderTextColor={dark ? '#cbd5e1' : '#475569'}
            autoCorrect={false}
            placeholder="Access token"
            secureTextEntry
            autoCapitalize="none"
            value={token}
            onChangeText={setToken}
            editable={!busy}
          />
          <Button
            title="Open local workspace"
            disabled={busy || !token}
            onPress={() => run(connect)}
          />
        </>
      ) : (
        <>
          <TextInput
            accessibilityLabel="Task"
            style={inputStyle}
            placeholderTextColor={dark ? '#cbd5e1' : '#475569'}
            placeholder="Task name"
            value={task}
            onChangeText={setTask}
            maxLength={100}
            editable={!busy && connection.canWrite}
          />
          <Button
            title="Queue task"
            disabled={busy || !connection.canWrite || !task.trim()}
            onPress={() =>
              run(async () => {
                await connection.queue.enqueue({
                  id: randomUUID(),
                  payload: { task: task.trim(), minutes: 15 },
                });
                setTask('');
                setQueued(await connection.store.list());
              })
            }
          />
          <Text style={textStyle}>
            {connection.canWrite ? 'Workspace member' : 'Read-only workspace'}
          </Text>
          <Text style={textStyle} accessibilityLiveRegion="polite">
            {queued.length} pending tasks
          </Text>
          <Text style={{ fontWeight: 'bold', color: foreground }}>
            Last refreshed records: {records.length}
          </Text>
          {dashboardMetrics(dashboardProfile as DashboardProfile, records).map(({ label, value }) => (
            <Text key={label} style={textStyle}>
              {label}: {value ?? 'Unavailable'}
            </Text>
          ))}
          {queued.map((row) => (
            <Text key={row.id} style={textStyle}>
              {row.payload.task} — pending sync
            </Text>
          ))}
          <Button title="Sync and refresh" disabled={busy} onPress={() => run(sync)} />
          <Button
            title="Discard pending tasks"
            disabled={busy || !queued.length}
            onPress={() =>
              Alert.alert(
                'Discard pending tasks?',
                'Unsynced tasks will be deleted from this device.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Discard',
                    style: 'destructive',
                    onPress: () =>
                      run(async () => {
                        await connection.store.clear();
                        setQueued([]);
                      }),
                  },
                ],
              )
            }
          />
          <Text style={[textStyle, { fontWeight: 'bold' }]}>Local push simulator</Text>
          <Text style={textStyle}>
            No device notification is sent. This exercises registration and replay only.
          </Text>
          <Button
            title="Register mock device"
            disabled={busy || !connection.canWrite}
            onPress={() => run(() => simulatePush('register'))}
          />
          <Button
            title="Simulate delivery"
            disabled={busy || !connection.canWrite}
            onPress={() => run(() => simulatePush('test'))}
          />
          <Button
            title="Revoke mock device"
            disabled={busy || !connection.canWrite}
            onPress={() => run(() => simulatePush('revoke'))}
          />
          <Text style={textStyle} accessibilityLiveRegion="polite">
            {pushStatus}
          </Text>
          <Button
            title="Sign out"
            disabled={busy}
            onPress={() => {
              pushOperation.current = null;
              setPushStatus('');
              setConnection(null);
              setRecords([]);
              setQueued([]);
              setTask('');
              setError('');
            }}
          />
        </>
      )}
      {error ? (
        <Text style={textStyle} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {records.map((record) => (
        <View key={record.id}>
          <Text style={textStyle}>{record.result?.task ?? 'Task'}</Text>
          <Text style={textStyle}>{record.result?.status ?? 'Unknown'}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
