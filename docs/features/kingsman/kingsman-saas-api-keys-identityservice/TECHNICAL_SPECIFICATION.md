# kingsman-saas-api-keys-identityservice — IdentityService (sdk/src/kingsman/saas-api-keys)

Release: 0.17.0 · Technical specification

## Implementation status
Source implementation exists; dedicated parity proof pending. Source declaration retained; individual exhaustive production/conformance verification not established.

## Source of truth
- `packages/sdk/src/kingsman/saas-api-keys.ts:34`
- `packages/sdk/package.json`

## Public contract / current implementation
```typescript
export class IdentityService {
constructor(
    private store: Store,
    private access: AccessService,
    private audit: AuditPort,
    private defaultTtlDays: number,
  )
async createServiceAccount(
    ctx: ActorContext,
    input: { name: string; scopes: string[]; ttlDays: number },
  )
async rotateServiceAccount(
    ctx: ActorContext,
    id: string,
    input: { revision: number; scopes: string[]; ttlDays: number },
  )
async revokeServiceAccount(ctx: ActorContext, id: string, revision: number)
async listServiceAccounts(ctx: ActorContext)
async createApiKey(
    ctx: ActorContext,
    input: { name: string; scopes: string[]; ttlDays?: number },
  )
async verifyApiKey(
    tenantId: string,
    key: string,
  ): Promise<{ id: string; scopes: string[]; serviceAccountId?: string } | undefined>
async revokeApiKey(ctx: ActorContext, id: string)
async listKeys(ctx: ActorContext)
}
```

## Configuration and dependencies
Use the matching @saplings/sdk export/subpath and required peer/optional runtime dependencies from package.json.

## Execution, persistence and consistency
Realm-scoped atomic credential/session/action/token transactions, stable production RSA and Argon2id provider, rotating refresh and bounded crypto/HTTP execution.

## Security boundary
Verify PKCE, issuer/audience/RS256, anti-replay and least-privileged client grants; never accept untrusted realm/tenant or persist plaintext credentials.

## Failure and recovery
Validate before side effects; reject invalid or unauthorized input. Return typed or structured errors where supported; surface failures, use bounded retries only for safe operations, and reconcile ambiguous external results before repeating mutations.

## Observability and capacity
Login errors, MFA required, token/replay/refresh rejection, breached-password checks, session revocation lag and credential events.

## Verification design
Add a focused fixture for IdentityService using its actual declaration, then assert success, edge/error cases and the applicable kingsman acceptance requirements. Test identity API using full RealmConfig, real Argon2id and stable RS256 signer, token/client/realm isolation, OTP, PKCE and refresh replay; run independent OIDC conformance.

## Deployment and compatibility
Use pnpm workspace builds and the matching 0.17.0 package versions. Retain the public contract, add type checks, execute relevant integration tests and collect release-source-bound evidence before promotion.

[Product specification](PRODUCT_SPECIFICATION.md) · [Gaps & improvements](GAPS_AND_IMPROVEMENTS.md)
