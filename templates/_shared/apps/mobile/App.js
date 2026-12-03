import React, { useRef, useState } from 'react';
import { Alert, Button, ScrollView, Text, TextInput, View } from 'react-native';
import { randomUUID, digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createOfflineQueue } from '@saplings/offline';
import { createSecureQueueStore } from './secure-queue.mjs';
import { dashboardProfile } from '../../packages/domain/dashboard-profile.mjs';
import { dashboardMetrics } from '../../packages/domain/dashboard.mjs';

const origin = process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:3000';
function endpoint(path = '/api/records') {
  const url = new URL(origin);
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1'))
  )
    throw Error('Use an HTTPS origin or local loopback');
  return new URL(path, url).href;
}
async function call(token, body, key, signal, path) {
  const response = await fetch(endpoint(path), {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json', 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
    redirect: 'error',
  });
  const value = await response.json();
  if (!response.ok) throw Error(value.error ?? 'Request failed');
  return value;
}
export default function App() {
  const [token, setToken] = useState('');
  const [connection, setConnection] = useState(null);
  const [task, setTask] = useState('');
  const [records, setRecords] = useState([]);
  const [queued, setQueued] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pushStatus, setPushStatus] = useState('');
  const pushOperation = useRef(null);
  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }
  async function connect() {
    endpoint();
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw Error('Enter your local reference token');
    await call(token, undefined, undefined, undefined, '/api/session');
    const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, origin + ':' + token);
    const store = createSecureQueueStore(SecureStore, 'saplings.queue.' + digest);
    const queue = createOfflineQueue(store, (operation, signal) =>
      call(token, operation.payload, operation.id, signal),
    );
    setQueued(await store.list());
    const deviceKey = 'saplings.mock-device.' + digest;
    let deviceId = await SecureStore.getItemAsync(deviceKey);
    if (!deviceId) {
      deviceId = randomUUID();
      await SecureStore.setItemAsync(deviceKey, deviceId);
    }
    setConnection({ store, queue, token, deviceId });
    setToken('');
  }
  async function sync() {
    const result = await connection.queue.flush();
    setQueued(await connection.store.list());
    if (result.stopped !== 'empty') throw Error('Pending tasks retained. Retry when connected.');
    setRecords(await call(connection.token));
  }
  async function simulatePush(action) {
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
    setPushStatus(result.status);
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 28, paddingTop: 64, gap: 12 }}>
      <Text style={{ fontSize: 26, fontWeight: 'bold', color: dashboardProfile.primary }}>
        {dashboardProfile.title}
      </Text>
      <Text>Local reference · Android and iOS · encrypted offline outbox</Text>
      {!connection ? (
        <>
          <TextInput
            accessibilityLabel="Access token"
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
            placeholder="Task name"
            value={task}
            onChangeText={setTask}
            maxLength={100}
            editable={!busy}
          />
          <Button
            title="Queue task"
            disabled={busy || !task.trim()}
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
          <Text accessibilityLiveRegion="polite">{queued.length} pending tasks</Text>
          <Text style={{ fontWeight: 'bold', color: dashboardProfile.primary }}>
            Last refreshed records: {records.length}
          </Text>
          {dashboardMetrics(dashboardProfile, records).map(({ label, value }) => (
            <Text key={label}>
              {label}: {value ?? 'Unavailable'}
            </Text>
          ))}
          {queued.map((row) => (
            <Text key={row.id}>{row.payload.task} — pending sync</Text>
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
          <Text style={{ fontWeight: 'bold' }}>Local push simulator</Text>
          <Text>No device notification is sent. This exercises registration and replay only.</Text>
          <Button
            title="Register mock device"
            disabled={busy}
            onPress={() => run(() => simulatePush('register'))}
          />
          <Button
            title="Simulate delivery"
            disabled={busy}
            onPress={() => run(() => simulatePush('test'))}
          />
          <Button
            title="Revoke mock device"
            disabled={busy}
            onPress={() => run(() => simulatePush('revoke'))}
          />
          <Text accessibilityLiveRegion="polite">{pushStatus}</Text>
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
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      {records.map((record) => (
        <View key={record.id}>
          <Text>{record.result?.task}</Text>
          <Text>{record.result?.status}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
