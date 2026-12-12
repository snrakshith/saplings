// Treat request bodies as data, never as MongoDB update expressions.
export function isSafeUpdateDocument(value) {
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return false;
  const pending = [value];
  let visited = 0;
  while (pending.length) {
    if (++visited > 10000) return false;
    const current = pending.pop();
    for (const [key, child] of Object.entries(current)) {
      if (key.startsWith('$') || key.includes('.') || ['__proto__', 'constructor', 'prototype'].includes(key)) return false;
      if (child && typeof child === 'object') {
        if (!Array.isArray(child) && Object.getPrototypeOf(child) !== Object.prototype) return false;
        pending.push(child);
      }
    }
  }
  return true;
}
