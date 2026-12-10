import { createSecureOfflineStore } from '@saplings/sdk/offline';

export function createSecureQueueStore(storage, key) {
  return createSecureOfflineStore({
    storage: {
      ...storage,
      getItemAsync: async (name) => (await storage.getItemAsync(name)) ?? null,
    },
    key,
    validatePayload: (value) =>
      Boolean(
        value &&
        typeof value.task === 'string' &&
        value.task.trim() &&
        value.task.length <= 100 &&
        value.minutes === 15,
      ),
  });
}
