import type { Event } from './types.js';
import { enforceSmallGroups } from './report-policy.js';
import { day, key } from './validation.js';

/** Immediate next event within 30 minutes, counted once per canonical subject per transition.
 * Input is the scoped, ordered event projection from the Miner engine.
 * No raw events, properties, or subject identifiers leave this function.
 */
export function paths(events: Event[], anchor: string, minimum: number) {
  key(anchor);
  const previous = new Map<string, Event>();
  const anchors = new Set<string>();
  const advanced = new Set<string>();
  const transitions = new Map<string, Set<string>>();
  for (const event of events) {
    const last = previous.get(event.subject);
    if (event.name === anchor) anchors.add(event.subject);
    if (last?.name === anchor && event.time - last.time <= 30 * 60_000) {
      advanced.add(event.subject);
      const subjects = transitions.get(event.name) ?? new Set<string>();
      subjects.add(event.subject);
      transitions.set(event.name, subjects);
    }
    previous.set(event.subject, event);
  }
  enforceSmallGroups(
    [
      anchors.size,
      advanced.size,
      anchors.size - advanced.size,
      ...[...transitions.values()].flatMap((group) => [group.size, anchors.size - group.size]),
    ],
    minimum,
  );
  const ranked = [...transitions]
    .map(([event, subjects]) => ({ event, users: subjects.size }))
    .sort((a, b) => b.users - a.users || a.event.localeCompare(b.event));
  return {
    anchor,
    subjects: anchors.size,
    withNextEvent: advanced.size,
    withoutNextEvent: anchors.size - advanced.size,
    transitions: ranked.slice(0, 20),
    truncated: ranked.length > 20,
  };
}

/** Distribution of exact distinct UTC days with the selected event in the window. */
export function stickiness(events: Event[], name: string, minimum: number) {
  key(name);
  const subjects = new Map<string, Set<number>>();
  for (const event of events) {
    if (event.name !== name) continue;
    const dates = subjects.get(event.subject) ?? new Set<number>();
    dates.add(Math.floor(event.time / day));
    subjects.set(event.subject, dates);
  }
  const buckets = new Map<number, number>();
  for (const dates of subjects.values())
    buckets.set(dates.size, (buckets.get(dates.size) ?? 0) + 1);
  enforceSmallGroups(
    [subjects.size, ...[...buckets.values()].flatMap((count) => [count, subjects.size - count])],
    minimum,
  );
  return {
    event: name,
    subjects: subjects.size,
    distribution: [...buckets]
      .sort(([a], [b]) => a - b)
      .map(([days, users]) => ({ days, users, rate: users / subjects.size })),
  };
}
