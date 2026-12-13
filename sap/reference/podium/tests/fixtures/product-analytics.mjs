/** Fixture-only deterministic events with pseudonymous users and stable UTC timestamps. */
export async function seedProductAnalytics(product, actor, anchor) {
  if (!actor.tenantId.startsWith('fixture-') || actor.environment !== 'development')
    throw Error('Fixture scope required.');
  if (!Number.isSafeInteger(anchor) || anchor % 86400000 !== 0)
    throw Error('UTC day anchor required.');
  const output = [];
  for (let i = 0; i < 3; i++) {
    const subject = 'u:fixture-' + i;
    const events = [['signup', 3], ['active', 1], ...(i !== 1 ? [['activated', 2]] : [])].map(
      ([kind, offset]) => ({
        id: 'fixture-' + i + '-' + kind + '-' + anchor,
        name: 'product.' + kind + '.v1',
        at: new Date(anchor - offset * 86400000 + 3600000).toISOString(),
        properties: { channel: 'web' },
      }),
    );
    output.push(await product.ingest({ ...actor, subject, consent: true }, events));
  }
  return output;
}
