import type { OfflineStore } from '@saplings/sdk/offline';

export interface Task {
  task: string;
  minutes: number;
}

export interface SecureStorage {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export function createSecureQueueStore(
  storage: SecureStorage,
  key: string,
): OfflineStore<Task> & { clear(): Promise<void> };
