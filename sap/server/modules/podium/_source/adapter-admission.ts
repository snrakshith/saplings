export type AdapterRevisionIdentity = { revision: number; digest: string };
/** A host-side admission fence, not a distributed transaction or cancellation
 * guarantee for an effect already dispatched. Resolve on every invocation. */
export async function admitAdapterInvocation<T extends AdapterRevisionIdentity, R>(options: {
  expected: T;
  current: () => T;
  resolve: (signal: AbortSignal) => Promise<boolean>;
  dispatch: (signal: AbortSignal) => Promise<R>;
  denied: () => R;
  signal: AbortSignal;
  conflict: () => Error;
}): Promise<R> {
  const { expected, current, resolve, dispatch, denied, signal, conflict } = options;
  const assertCurrent = () => {
    signal.throwIfAborted();
    const actual = current();
    if (actual.revision !== expected.revision || actual.digest !== expected.digest)
      throw conflict();
  };
  assertCurrent();
  if (!(await resolve(signal))) return denied();
  // No asynchronous gap between the final authority check and invoking dispatch.
  assertCurrent();
  return dispatch(signal);
}
