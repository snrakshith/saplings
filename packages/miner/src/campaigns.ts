import type { Event, EventInput, Schema, Window } from './types.js';
import { day, key, reject, window } from './validation.js';

export const campaignSchemas = Object.freeze({
  'campaign.touch.v1': Object.freeze({ source: 'string', medium: 'string' } as const),
  'campaign.conversion.v1': Object.freeze({} as const),
  'coupon.redeemed.v1': Object.freeze({ code: 'string' } as const),
  'coupon.converted.v1': Object.freeze({ code: 'string' } as const),
});
const sources = ['direct', 'search', 'social', 'email', 'partner', 'other'];
const mediums = ['organic', 'paid', 'referral', 'email', 'direct', 'other'];

export function registerCampaignSchemas(
  schemas: Readonly<Record<string, Schema>>,
): Readonly<Record<string, Schema>> {
  for (const [name, schema] of Object.entries(campaignSchemas)) {
    if (Object.hasOwn(schemas, name)) {
      const old = schemas[name];
      if (
        Object.keys(old).length !== Object.keys(schema).length ||
        Object.entries(schema).some(([field, type]) => old[field] !== type)
      )
        reject('Incompatible campaign event schema: ' + name);
    }
  }
  return { ...schemas, ...campaignSchemas };
}

export function cleanCampaignEvent(input: EventInput): EventInput {
  const id = key(input.id);
  const name = key(input.name);
  const p = input.properties ?? {};
  if (!p || typeof p !== 'object' || Array.isArray(p))
    return reject('Invalid campaign properties.');
  if (name === 'campaign.touch.v1') {
    if (
      Object.keys(p).length !== 2 ||
      typeof p.source !== 'string' ||
      typeof p.medium !== 'string' ||
      !sources.includes(p.source) ||
      !mediums.includes(p.medium)
    )
      return reject('Invalid campaign source or medium.');
    return { id, name, at: input.at, properties: { source: p.source, medium: p.medium } };
  }
  if (name === 'coupon.redeemed.v1' || name === 'coupon.converted.v1') {
    if (
      Object.keys(p).length !== 1 ||
      typeof p.code !== 'string' ||
      !/^[A-Z0-9_-]{1,40}$/.test(p.code)
    )
      return reject('Invalid coupon campaign code.');
    return { id, name, at: input.at, properties: { code: p.code } };
  }
  if (name !== 'campaign.conversion.v1' || Object.keys(p).length !== 0)
    return reject('Invalid conversion event.');
  return { id, name, at: input.at, properties: {} };
}

/** Last touch, within the supplied half-open UTC report window. One conversion per subject. */
export function campaignReport(events: Event[], range: Window, attributionDays: unknown) {
  window(range, 90);
  if (
    typeof attributionDays !== 'number' ||
    !Number.isSafeInteger(attributionDays) ||
    attributionDays < 1 ||
    attributionDays > 30
  )
    return reject('Attribution window must be 1–30 days.');
  if (events.length > 50_000) return reject('Choose a shorter time range.', 413);
  const rows = events
    .filter((e) => e.time >= range.from && e.time < range.to)
    .sort((a, b) => a.time - b.time || (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  const last = new Map<string, Event>();
  const converted = new Set<string>();
  const groups = new Map<
    string,
    { source: string; medium: string; touches: number; conversions: number }
  >();
  const coupons = new Map<
    string,
    { code: string; redemptions: number; redeemed: Set<string>; converted: Set<string> }
  >();
  let unattributed = 0;
  for (const event of rows) {
    if (!Object.hasOwn(campaignSchemas, event.name)) continue;
    const clean = cleanCampaignEvent({
      id: event.id,
      name: event.name,
      properties: event.properties,
    });
    if (event.name === 'campaign.touch.v1') {
      const source = String(clean.properties!.source),
        medium = String(clean.properties!.medium);
      const id = JSON.stringify([source, medium]);
      const group = groups.get(id) ?? { source, medium, touches: 0, conversions: 0 };
      group.touches++;
      groups.set(id, group);
      last.set(event.subject, event);
    } else if (event.name === 'campaign.conversion.v1') {
      if (converted.has(event.subject)) continue;
      converted.add(event.subject);
      const touch = last.get(event.subject);
      if (!touch || event.time - touch.time > attributionDays * day) unattributed++;
      else
        groups.get(JSON.stringify([touch.properties.source, touch.properties.medium]))!
          .conversions++;
    } else {
      const code = String(clean.properties!.code);
      let group = coupons.get(code);
      if (!group) {
        if (coupons.size >= 200)
          return reject('Too many coupon codes. Choose a shorter time range.', 413);
        group = { code, redemptions: 0, redeemed: new Set(), converted: new Set() };
        coupons.set(code, group);
      }
      if (event.name === 'coupon.redeemed.v1') {
        group.redemptions++;
        group.redeemed.add(event.subject);
      } else if (group.redeemed.has(event.subject)) group.converted.add(event.subject);
    }
  }
  return {
    attributionDays,
    model: 'last-touch-in-report-window' as const,
    unattributed,
    campaigns: [...groups.values()].sort((a, b) =>
      (a.source + ':' + a.medium).localeCompare(b.source + ':' + b.medium),
    ),
    coupons: [...coupons.values()]
      .map((g) => ({
        code: g.code,
        redemptions: g.redemptions,
        uniqueRedeemers: g.redeemed.size,
        conversions: g.converted.size,
        conversionRate: g.redeemed.size ? g.converted.size / g.redeemed.size : null,
      }))
      .sort((a, b) => a.code.localeCompare(b.code)),
  };
}
