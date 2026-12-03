import React, { useState } from 'react';
import { Alert, Button, ScrollView, Text, TextInput, View } from 'react-native';
import { randomUUID, digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { createOfflineQueue } from '@saplings/offline';
import { createSecureQueueStore } from './secure-queue.mjs';

const origin = process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:3000';
function endpoint() {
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
  return new URL('/api/records', url).href;
}
async function call(token, body, key, signal) {
  const response = await fetch(endpoint(), {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json', 'Idempotency-Key': key } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal,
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
    const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, origin + ':' + token);
    const store = createSecureQueueStore(SecureStore, 'saplings.queue.' + digest);
    const queue = createOfflineQueue(store, (operation, signal) =>
      call(token, operation.payload, operation.id, signal),
    );
    setQueued(await store.list());
    setConnection({ store, queue, token });
    setToken('');
  }
  async function sync() {
    const result = await connection.queue.flush();
    setQueued(await connection.store.list());
    if (result.stopped !== 'empty') throw Error('Pending tasks retained. Retry when connected.');
    setRecords(await call(connection.token));
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 28, paddingTop: 64, gap: 12 }}>
      <Text style={{ fontSize: 26, fontWeight: 'bold' }}>Mobile task capture</Text>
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
          <Button
            title="Sign out"
            disabled={busy}
            onPress={() => {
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
