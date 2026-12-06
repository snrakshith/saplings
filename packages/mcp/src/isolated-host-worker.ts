// Internal fork entry point. Only trusted parent configuration can select a module.
process.once('disconnect', () => process.exit(1));
process.once('message', async (message: unknown) => {
  try {
    const m = message as {
      module?: unknown;
      exportName?: unknown;
      input?: unknown;
      operationId?: unknown;
      deadlineMs?: unknown;
    } | null;
    if (
      !m ||
      typeof m.module !== 'string' ||
      typeof m.exportName !== 'string' ||
      typeof m.input !== 'string' ||
      Buffer.byteLength(m.input) > 65536 ||
      typeof m.operationId !== 'string' ||
      !/^[a-f0-9-]{36}$/.test(m.operationId) ||
      typeof m.deadlineMs !== 'number' ||
      !Number.isSafeInteger(m.deadlineMs) ||
      m.deadlineMs <= Date.now() ||
      !/^[A-Za-z_$][A-Za-z0-9_$]{0,63}$/.test(m.exportName)
    )
      throw Error('Invalid host operation');
    const url = new URL(m.module);
    if (url.protocol !== 'file:' || url.search || url.hash) throw Error('Invalid host module');
    const loaded = await import(url.href),
      operation = loaded[m.exportName];
    if (typeof operation !== 'function') throw Error('Unavailable host operation');
    if (m.deadlineMs <= Date.now()) throw Error('Host operation expired');
    // Trusted adapters may use this invocation identity/deadline to fence remote writes.
    const context = Object.freeze({ operationId: m.operationId, deadlineMs: m.deadlineMs });
    const output = JSON.stringify(await operation(JSON.parse(m.input), context));
    if (!output || Buffer.byteLength(output) > 1024 * 1024 || !process.send)
      throw Error('Invalid host result');
    process.send({ output }, (error) => process.exit(error ? 1 : 0));
  } catch {
    process.exit(1);
  }
});
