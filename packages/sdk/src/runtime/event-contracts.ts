import { fail, integer, object, text } from './primitives.js';
import type { ActorContext, JsonRecord } from '../types.js';
import { scope } from './primitives.js';

export interface EventContract {
  type: string;
  version: number;
  validate: (payload: JsonRecord) => JsonRecord;
}

/** Host-registered event contracts. Unknown versions fail closed; no delivery semantics. */
export class EventContractRegistry {
  private readonly contracts = new Map<string, EventContract['validate']>();

  register(contract: EventContract) {
    const key = this.key(contract.type, contract.version);
    if (typeof contract.validate !== 'function' || this.contracts.has(key))
      return fail('Duplicate or invalid event contract');
    this.contracts.set(key, contract.validate);
  }

  parse(ctx: ActorContext, type: string, version: number, payload: unknown) {
    scope(ctx);
    const validate = this.contracts.get(this.key(type, version));
    if (!validate) return fail('Unknown event contract');
    const data = object(payload);
    if (Buffer.byteLength(JSON.stringify(data)) > 64 * 1024) return fail('Event too large');
    const result = object(validate(structuredClone(data)));
    if (Buffer.byteLength(JSON.stringify(result)) > 64 * 1024) return fail('Event too large');
    return { tenantId: ctx.tenantId, type, version, data: structuredClone(result) };
  }

  private key(type: string, version: number) {
    text(type, 'event type', 128);
    if (!/^[a-z][a-z0-9_.-]*$/.test(type)) return fail('Invalid event type');
    integer(version, 'event version', 1, 10000);
    return JSON.stringify([type, version]);
  }
}
