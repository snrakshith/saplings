import { randomBytes } from 'node:crypto';
import {
  addSupportComment,
  supportTicketDetail,
  tenantIsActive,
  SaplingError,
  type SaplingSDK,
  type ActorContext,
  type JsonRecord,
} from '@saplings/sdk';
import type { CustomerSession } from '../../contracts.js';
import { InputError } from '../input.js';
export type AccountSection = 'team' | 'billing' | 'tickets';
export type AccountRow = { id: string; label: string; status: string; reference?: string };
export type AccountPage = { items: AccountRow[]; next: string | null };
export type CustomerAccountBinding = {
  sdk: SaplingSDK;
  context: ActorContext;
  billingCustomerId: string;
};
export interface CustomerAccountProvider {
  list(session: CustomerSession, section: AccountSection, after?: string): Promise<AccountPage>;
  reviewTarget(session: CustomerSession, section: 'team' | 'billing', id: string): Promise<string>;
  ticket(session: CustomerSession, id: string, after?: string): Promise<unknown>;
  comment(session: CustomerSession, id: string, body: string, key: string): Promise<unknown>;
}
type Row = JsonRecord & { id: string };
const safeId = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(v);
const label = (v: unknown, fallback: string) =>
  typeof v === 'string' && v.trim() ? v.slice(0, 200) : fallback;
const configuration = {
  team: { collection: 'memberships', permission: 'memberships:read' },
  billing: { collection: 'subscriptions', permission: 'capabilities:SAAS-035:list' },
  tickets: { collection: 'tickets', permission: 'capabilities:SAAS-178:list' },
} as const;
/** The host supplies the authorized SDK principal and billing customer ID for an already verified customer session.
 * Do not synthesize this binding from request parameters or use an operator credential.
 */
export function createSdkCustomerAccounts(
  resolve: (
    session: CustomerSession,
  ) => CustomerAccountBinding | undefined | Promise<CustomerAccountBinding | undefined>,
): CustomerAccountProvider {
  const cursors = new Map<string, { scope: string; after: string; expires: number }>();
  async function binding(session: CustomerSession) {
    const bound = await resolve(session);
    if (
      !bound ||
      bound.context.tenantId !== session.tenantId ||
      !bound.context.actorId ||
      !bound.billingCustomerId ||
      !(await tenantIsActive(bound.sdk.store, session.tenantId))
    )
      throw new InputError('Customer application access unavailable.', 403);
    return bound;
  }
  function scope(session: CustomerSession, section: AccountSection) {
    return JSON.stringify([session.tenantId, session.actorId, section]);
  }
  function cursor(session: CustomerSession, section: AccountSection, after: string) {
    const now = Date.now();
    for (const [k, v] of cursors) if (v.expires <= now) cursors.delete(k);
    if (cursors.size >= 2000) cursors.delete(cursors.keys().next().value!);
    const token = randomBytes(24).toString('base64url');
    cursors.set(token, { scope: scope(session, section), after, expires: now + 600000 });
    return token;
  }
  async function visible(bound: CustomerAccountBinding, section: AccountSection, row: Row) {
    if (!safeId(row.id)) return false;
    if (section === 'billing' && row.customerId !== bound.billingCustomerId) return false;
    if (section === 'tickets' && row.requester !== bound.context.actorId) return false;
    return bound.sdk.access.has(bound.context, configuration[section].permission, row);
  }
  async function project(
    bound: CustomerAccountBinding,
    section: AccountSection,
    row: Row,
  ): Promise<AccountRow> {
    if (section === 'team')
      return {
        id: row.id,
        label: label(row.userId, 'Member'),
        status: label(row.status, 'recorded'),
        reference: label(row.role, 'member'),
      };
    if (section === 'tickets')
      return {
        id: row.id,
        label: label(row.subject, 'Support ticket'),
        status: label(row.status, 'unknown'),
      };
    const plan = safeId(row.planId)
      ? await bound.sdk.store.get<Row>(bound.context.tenantId, 'plans', row.planId)
      : undefined;
    return {
      id: row.id,
      label: label(plan?.name, 'Subscription'),
      status: label(row.status, 'unknown'),
    };
  }
  async function translate<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof SaplingError && [400, 401, 403, 404, 409, 429, 503].includes(e.statusCode))
        throw new InputError('Customer application request denied or unavailable.', e.statusCode);
      throw e;
    }
  }
  return {
    list: (session, section, after) =>
      translate(async () => {
        const bound = await binding(session),
          { sdk, context } = bound;
        await sdk.access.requireService(context, configuration[section].permission);
        let from: string | undefined;
        if (after) {
          const entry = cursors.get(after);
          if (!entry || entry.expires <= Date.now() || entry.scope !== scope(session, section))
            throw new InputError('Unknown customer page cursor.');
          from = entry.after;
        }
        if (!sdk.store.page)
          throw new InputError('Customer application pagination unavailable.', 503);
        const page = await sdk.store.page<Row>(
          context.tenantId,
          configuration[section].collection,
          50,
          from,
        );
        const items: AccountRow[] = [];
        for (const row of page.items)
          if (await visible(bound, section, row)) items.push(await project(bound, section, row));
        return { items, next: page.next ? cursor(session, section, page.next) : null };
      }),
    reviewTarget: (session, section, id) =>
      translate(async () => {
        const bound = await binding(session);
        await bound.sdk.access.requireService(bound.context, configuration[section].permission);
        const row = await bound.sdk.store.get<Row>(
          bound.context.tenantId,
          configuration[section].collection,
          id,
        );
        if (!row || !(await visible(bound, section, row)))
          throw new InputError('Customer account resource not found.', 404);
        // The request is for an operator to review; it does not mutate payment or membership authority.
        return (
          (section === 'team' ? 'Team membership review: ' : 'Billing subscription review: ') + id
        );
      }),
    ticket: (session, id, after) =>
      translate(async () => {
        const bound = await binding(session);
        await bound.sdk.access.requireService(bound.context, 'capabilities:SAAS-178:list');
        return supportTicketDetail(bound.sdk, bound.context, { id, after }, false);
      }),
    comment: (session, id, body, key) =>
      translate(async () => {
        const bound = await binding(session);
        await bound.sdk.access.requireService(bound.context, 'capabilities:SAAS-178:list');
        return addSupportComment(
          bound.sdk,
          bound.context,
          { id, body, key, internal: false },
          false,
        );
      }),
  };
}
