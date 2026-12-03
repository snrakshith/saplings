/** Small encrypted outbox. Native adapter is injected so the queue can be tested without a device. */
export function createSecureQueueStore(storage, key) {
  let chain = Promise.resolve();
  const serialized = (operation) => {
    const next = chain.then(operation);
    chain = next.catch(() => {});
    return next;
  };
  async function read() {
    const value = await storage.getItemAsync(key);
    if (!value) return [];
    const rows = JSON.parse(value);
    if (
      !Array.isArray(rows) ||
      rows.length > 5 ||
      rows.some(
        (row) =>
          typeof row.id !== 'string' ||
          !/^[a-f0-9-]{36}$/.test(row.id) ||
          typeof row.payload?.task !== 'string' ||
          row.payload.task.length > 100 ||
          row.payload.minutes !== 15,
      )
    )
      throw Error('Stored queue is invalid');
    return rows;
  }
  async function write(rows) {
    if (!rows.length) return storage.deleteItemAsync(key);
    const value = JSON.stringify(rows);
    // Conservative encoded-length bound for native secure storage.
    if (rows.length > 5 || encodeURIComponent(value).length > 1500)
      throw Error('Encrypted queue full');
    await storage.setItemAsync(key, value);
  }
  return {
    list: () => serialized(read),
    add: (operation) =>
      serialized(async () => {
        const rows = await read();
        if (rows.some((row) => row.id === operation.id)) throw Error('Duplicate operation');
        if (
          !/^[a-f0-9-]{36}$/.test(operation.id) ||
          typeof operation.payload?.task !== 'string' ||
          !operation.payload.task.trim() ||
          operation.payload.task.length > 100 ||
          operation.payload.minutes !== 15
        )
          throw Error('Invalid task');
        await write([...rows, operation]);
      }),
    remove: (id) => serialized(async () => write((await read()).filter((row) => row.id !== id))),
    clear: () => serialized(() => storage.deleteItemAsync(key)),
  };
}
