import React, { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { v4 as uuid } from 'uuid';
import { createWorkspaceRepository } from './repository';
import seed from './workspace.json';
import type { WorkspaceData } from './types';

const repository = createWorkspaceRepository(AsyncStorage, seed);
const Context = createContext<{
  data: WorkspaceData;
  update: (change: (value: WorkspaceData) => WorkspaceData) => Promise<boolean>;
  busy: boolean;
  error: string;
  open: boolean;
  setOpen: (open: boolean) => void;
  id: () => string;
} | null>(null);

export function WorkspaceProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: (error: string, retry: () => void) => React.ReactNode;
}) {
  const data = useSyncExternalStore(
    repository.subscribe,
    repository.getSnapshot,
    repository.getSnapshot,
  );
  const [pending, setPending] = useState(0);
  const busy = pending > 0;
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  function load() {
    setError('');
    void repository
      .load()
      .catch(() =>
        setError('Local workspace could not be read. Existing data was not overwritten.'),
      );
  }
  useEffect(load, []);
  async function update(change: (value: WorkspaceData) => WorkspaceData) {
    setPending((count) => count + 1);
    setError('');
    try {
      await repository.update(change);
      return true;
    } catch {
      setError('Changes could not be saved. Please retry.');
      return false;
    } finally {
      setPending((count) => count - 1);
    }
  }
  if (!data) return <>{fallback(error, load)}</>;
  return (
    <Context.Provider value={{ data, update, busy, error, open, setOpen, id: () => uuid() }}>
      {children}
    </Context.Provider>
  );
}
export function useLocalWorkspace() {
  const context = useContext(Context);
  if (!context) throw new Error('Workspace provider required');
  return context;
}
