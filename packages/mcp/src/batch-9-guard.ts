import { createHash } from 'node:crypto';

export type Batch9Confirmation = (
  review: Readonly<{ tool: string; digest: string; arguments: unknown }>,
  signal: AbortSignal,
) => boolean | Promise<boolean>;

/** Host-only confirmation callback. A tool argument or generated document cannot authorize a mutation.
 * A budget is scoped to one MCP server instance; create a fresh instance for a fresh session.
 * Cancellation is cooperative: a provider that ignores the signal may still finish its side effect.
 */
export function createBatch9McpGuard(
  options: {
    confirm?: Batch9Confirmation;
    maxOperations?: number;
    maxConcurrent?: number;
    timeoutMs?: number;
  } = {},
) {
  const max = options.maxOperations ?? 100,
    concurrent = options.maxConcurrent ?? 2,
    timeout = options.timeoutMs ?? 30000;
  if (
    !Number.isSafeInteger(max) ||
    max < 1 ||
    !Number.isSafeInteger(concurrent) ||
    concurrent < 1 ||
    !Number.isSafeInteger(timeout) ||
    timeout < 1
  )
    throw new Error('Invalid MCP budget');
  if (max > 10000 || concurrent > 100 || timeout > 300000) throw new Error('Invalid MCP budget');
  let used = 0,
    active = 0;
  const mutations = new Set(['invoke_host_plugin', 'scan_security', 'run_quality_checks']);
  return {
    async run<T>(
      tool: string,
      input: unknown,
      operation: (signal: AbortSignal) => T | Promise<T>,
      external?: AbortSignal,
    ): Promise<T> {
      if (external?.aborted || used >= max || active >= concurrent)
        throw new Error('MCP operation budget exhausted or cancelled');
      used++;
      active++;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      external?.addEventListener('abort', cancel, { once: true });
      if (external?.aborted) cancel();
      const timer = setTimeout(cancel, timeout);
      const work = async () => {
        if (controller.signal.aborted) throw new Error('MCP operation cancelled');
        if (mutations.has(tool)) {
          const data = JSON.stringify(input);
          if (!data || Buffer.byteLength(data) > 65536)
            throw new Error('Mutation arguments exceed limit');
          const review = {
            tool,
            digest: createHash('sha256')
              .update(tool + '\0' + data)
              .digest('hex'),
            arguments: JSON.parse(data) as unknown,
          };
          if (
            !options.confirm ||
            !(await options.confirm(review, controller.signal)) ||
            controller.signal.aborted
          )
            throw new Error('Host confirmation required');
          if (JSON.stringify(input) !== data)
            throw new Error('Reviewed mutation arguments changed');
        }
        const result = await operation(controller.signal);
        if (controller.signal.aborted) throw new Error('MCP operation cancelled');
        return result;
      };
      // Do not release concurrency when the caller times out but host work still runs.
      // Attach settlement handlers so a late rejection cannot become unhandled.
      const running = Promise.resolve()
        .then(work)
        .finally(() => {
          active--;
        });
      let rejectAbort: () => void = () => {};
      const cancelled = new Promise<never>((_resolve, reject) => {
        rejectAbort = () => reject(new Error('MCP operation cancelled'));
        controller.signal.addEventListener('abort', rejectAbort, { once: true });
        if (controller.signal.aborted) rejectAbort();
      });
      try {
        return await Promise.race([running, cancelled]);
      } finally {
        clearTimeout(timer);
        external?.removeEventListener('abort', cancel);
        controller.signal.removeEventListener('abort', rejectAbort);
      }
    },
    status: () => ({ used, active, remaining: max - used }),
  };
}
