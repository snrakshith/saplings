import { AsyncLocalStorage } from 'node:async_hooks';
import { IdentityError } from './config.js';

const context = new AsyncLocalStorage<string | undefined>();

/** The confidential platform host supplies a server-generated request ID, never a
 * browser body field. Scope it to this async operation; direct native calls do
 * not inherit correlation from another concurrent request. It is not authority.
 */
export function withOrganizationAuditCorrelation<T>(
  requestId: string | undefined,
  run: () => Promise<T>,
) {
  if (
    requestId !== undefined &&
    (typeof requestId !== 'string' ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(requestId))
  )
    throw new IdentityError('INVALID_INPUT', 'Invalid audit request ID');
  return context.run(requestId, run);
}

export function organizationAuditCorrelation(): { requestId?: string } {
  const requestId = context.getStore();
  return requestId === undefined ? {} : { requestId };
}
