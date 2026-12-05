/** One-shot fault injection. Never used by production startup or a public route. */
export function createFaultPlan() {
  const pending = new Map();
  return {
    arm(operation, phase = 'before') {
      if (!/^[a-z][a-z0-9.-]{0,80}$/.test(operation) || !['before', 'after'].includes(phase))
        throw Error('Invalid fixture fault');
      pending.set(operation, phase);
    },
    checkpoint(operation, phase) {
      if (pending.get(operation) !== phase) return;
      pending.delete(operation);
      throw Error('Simulated ' + phase + ' failure: ' + operation);
    },
    reset() {
      pending.clear();
    },
  };
}

export function fixtureTenant(tenant) {
  if (typeof tenant !== 'string' || !/^fixture-[a-z0-9-]{1,100}$/.test(tenant))
    throw Error('Fixture-only tenant required');
  return tenant;
}
