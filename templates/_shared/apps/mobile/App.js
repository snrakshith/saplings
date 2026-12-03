import React, { useState } from 'react';
import { Button, ScrollView, Text, TextInput, View } from 'react-native';
import { randomUUID } from 'expo-crypto';

const origin = process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:3000';
export default function App() {
  const [token, setToken] = useState('');
  const [task, setTask] = useState('');
  const [records, setRecords] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  async function call(body, key) {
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
    const response = await fetch(new URL('/api/records', url).href, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json', 'Idempotency-Key': key } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const value = await response.json();
    if (!response.ok) throw Error(value.error ?? 'Request failed');
    return value;
  }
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
  return (
    <ScrollView contentContainerStyle={{ padding: 28, paddingTop: 64, gap: 12 }}>
      <Text style={{ fontSize: 26, fontWeight: 'bold' }}>Mobile task capture</Text>
      <Text>Local reference · Android and iOS</Text>
      <TextInput
        accessibilityLabel="Access token"
        placeholder="Access token"
        secureTextEntry
        autoCapitalize="none"
        value={token}
        onChangeText={(value) => {
          setToken(value);
          setRecords([]);
          setPending(null);
        }}
        editable={!busy}
      />
      <TextInput
        accessibilityLabel="Task"
        placeholder="Task name"
        value={task}
        onChangeText={setTask}
        editable={!busy}
      />
      <Button
        title="Capture task"
        disabled={busy || !task.trim() || !token}
        onPress={() =>
          run(async () => {
            const key = pending?.task === task ? pending.key : randomUUID();
            setPending({ task, key });
            await call({ task, minutes: 15 }, key);
            setRecords(await call());
            setPending(null);
            setTask('');
          })
        }
      />
      <Button
        title="Refresh"
        disabled={busy || !token}
        onPress={() => run(async () => setRecords(await call()))}
      />
      <Button
        title="Sign out"
        disabled={busy}
        onPress={() => {
          setToken('');
          setRecords([]);
          setPending(null);
        }}
      />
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
