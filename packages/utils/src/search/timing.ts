/** Platform-neutral input timing helpers, shared by search and UIKit. */
export const debounce = <A extends unknown[]>(fn: (...args: A) => void, waitMs: number) => {
  let timer: ReturnType<typeof setTimeout> | undefined, pending: A | undefined;
  const invoke = () => {
    const args = pending;
    pending = undefined;
    timer = undefined;
    if (args) fn(...args);
  };
  const wrapped = (...args: A) => {
    if (timer) clearTimeout(timer);
    pending = args;
    timer = setTimeout(invoke, waitMs);
  };
  wrapped.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  };
  wrapped.flush = () => {
    if (timer) {
      clearTimeout(timer);
      invoke();
    }
  };
  return wrapped;
};
export const throttle = <A extends unknown[]>(fn: (...args: A) => void, waitMs: number) => {
  let last = 0;
  return (...args: A) => {
    const now = Date.now();
    if (now - last >= waitMs) {
      last = now;
      fn(...args);
    }
  };
};
