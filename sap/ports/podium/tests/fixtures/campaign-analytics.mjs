/** Development-only, deterministic campaign fixture; no real user identifiers. */
export async function seedCampaignAnalytics(miner, actor, anchor) {
  if (
    actor.environment !== 'development' ||
    !actor.tenantId.startsWith('fixture-') ||
    !actor.consent
  )
    throw Error('Fixture scope and consent required.');
  const day = 86400000;
  const events = [
    ['one', 'campaign.touch.v1', 3, { source: 'search', medium: 'organic' }],
    ['one', 'campaign.touch.v1', 2, { source: 'email', medium: 'email' }],
    ['one', 'campaign.conversion.v1', 1, {}],
    ['one', 'coupon.redeemed.v1', 2, { code: 'FIXTURE' }],
    ['one', 'coupon.converted.v1', 1, { code: 'FIXTURE' }],
    ['two', 'campaign.conversion.v1', 1, {}],
  ];
  return Promise.all(
    events.map(([subject, name, days, properties], i) =>
      miner.track(
        { ...actor, subject: 'u:fixture-' + subject },
        {
          id: 'campaign-fixture-' + i + '-' + anchor,
          name,
          at: new Date(anchor - days * day).toISOString(),
          properties,
        },
      ),
    ),
  );
}
