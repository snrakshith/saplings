# @saplings/sdk/kingsman

Configure a tenant-aware identity realm for application identity, memberships, sessions, and OAuth/OIDC flows.

## Install

```bash
npm install @saplings/sdk
```

## Quick start

```ts
import { loadRealmConfig, validateRealmConfig } from '@saplings/sdk/kingsman';

const config = validateRealmConfig(await loadRealmConfig('./RealmConfig-full.json'));
console.log(config.metadata.environment);
```

## API and integration

- Adapt the [sample realm config](https://github.com/snrakshith/saplings/blob/main/starter/backend/src/config/kingsman.ts) and set issuers, client IDs, and redirect URIs for your deployment.
- `new IdentityPlatform(config, dependencies?)` creates the realm. `createIdentityHttpHandler(realm, options)` exposes HTTP flows, using your verified browser authentication callback.
- Production requires a persistent transactional store, stable RSA signing keys, an Argon2id adapter, and actual delivery integrations. Read the coverage guide before enabling external identity providers.

Read the [integration guide](https://github.com/snrakshith/saplings/blob/main/docs/platforms/kingsman/TECHNICAL_SPECIFICATION.md) for configuration and operational details.

## Architecture and trust boundaries

Kingsman manages realm-scoped identity, sessions, token issuance and selected OAuth/OIDC flows. It is a library embedded in an application, not a fully hosted identity provider. The host supplies browser authentication, durable stores, secret handling, delivery and application authorization.

```text
Browser -> application sign-in -> Kingsman realm -> code / tokens
API -> verify issuer, audience, expiry and token use -> authorize resource
```

A realm's identifier and issuer are security boundaries. An organization membership or token role does not automatically authorize access to another application's resources.

## Realm configuration

| Area | What to define |
| --- | --- |
| metadata | Stable realm name, environment and display name |
| frontend | Canonical issuer URL, consistent with the deployed origin |
| keys / tokens | Signing policy, access TTL, refresh rotation and replay handling |
| sessions | Idle and maximum lifetimes |
| security | Argon2id policy, brute force and optional breach checks |
| clients | Client ID, public or confidential type, allowed grants and exact redirect URIs |
| registration / roles | Application-specific enrollment and default permissions |

The [Starter realm configuration](https://github.com/snrakshith/saplings/blob/main/starter/backend/src/config/kingsman.ts) is an executable reference. A public browser client uses authorization code with S256 PKCE; keep confidential client credentials server-side.

## Inspect a development realm

With a reviewed development realm JSON file:

```ts
import { IdentityPlatform, loadRealmConfig } from '@saplings/sdk/kingsman';

const config = await loadRealmConfig('./realm.json');
const identity = new IdentityPlatform(config);
console.log(identity.realm, identity.issuer);
console.log(identity.capabilities);
console.log(identity.jwks());
```

This example is for metadata inspection, not password login. Development defaults may create an in-memory store and ephemeral RSA signing key. A real password flow needs an Argon2id adapter even in development. Never expose private keys, credentials or refresh tokens in logs.

## Host OAuth/OIDC routes

`createIdentityHttpHandler(identity, { authenticateBrowser })` exposes the realm HTTP flows. Supply a callback that authenticates the incoming browser request against your application's verified session and returns the verified Kingsman session token. Never obtain this token from a query string or arbitrary header.

The handler serves the discovery document at the issuer path plus `/.well-known/openid-configuration`. Discover the authorization, token, JWKS and userinfo endpoints from that document rather than hardcoding client URLs. Implement client-side state and nonce validation and PKCE S256; exchange the code on the intended client and reject unexpected redirects.

| Flow | Integration responsibility |
| --- | --- |
| Authorization code | Browser authentication, exact redirect URI and PKCE verifier |
| Client credentials | Confidential client secret and appropriate service permissions |
| Refresh | Secure storage, rotation, replay handling and session revocation |
| Userinfo | Valid bearer token and permitted claims |
| Introspection / revocation | Authorized client and suitable token handling |

## Server dependencies

| Dependency | Why it matters |
| --- | --- |
| store | Persistent realm-scoped transactions for users, sessions and token state |
| signingKey | Stable matching RSA key pair, at least 2048 bits; coordinate rotation |
| passwordHasher | Actual Argon2id hash and verification |
| resolveSecret | Resolve protected secret references outside public configs |
| sendAction | Deliver verification and other action messages when enabled |
| breachedPassword | Enforce breach policy when configured |
| authenticateBrowser | Connect the realm's authorization flow to verified application login |
| onEvent | Record appropriate audit events without secrets |

Production construction rejects an in-memory store, missing signing key or missing password hasher. Enabled external identity providers are rejected in production until integrated through an approved broker. Google, SAML, LDAP, WebAuthn and other capabilities listed as integration-required are not automatically supported by configuration alone.

## Protect an application API

Validate access token signature, issuer, expected audience, expiration and token use on the server. Use trusted claims to resolve actor and tenant, then enforce resource access using application policy. Keep access tokens short-lived, handle session revocation and never use an ID token as an API access token. For ingress integration see [Harbor](https://github.com/snrakshith/saplings/tree/main/packages/harbor).

## Verification checklist and troubleshooting

| Scenario | Verify |
| --- | --- |
| Public browser client | Correct issuer, registered redirect and S256 code exchange |
| Wrong redirect or code verifier | Rejected without issuing tokens |
| Expired or wrong-audience token | Rejected by receiving API |
| Refresh replay | Family revocation behavior |
| User disabled or session revoked | Continued access follows the configured validation and revocation policy |
| Cross-tenant request | Application resource authorization rejects it |
| Restart and replica handoff | Shared sessions and stable keys remain usable |

For issuer mismatch check the deployment origin and discovery metadata. For login failure verify browser authentication, client grants and password adapter. For token failures check clock synchronization, issuer, audience and stable signing keys. Do not weaken validation to resolve a configuration mismatch.

Run `pnpm run build:platforms` and `pnpm run test:platforms` from the repository root. The [durable Starter](https://github.com/snrakshith/saplings/blob/main/starter/README.md#run-the-durable-stack) exercises real local sign-in and persistence; independent protocol and deployment validation is still required.

## Hands-on tutorials

- [OIDC realm tutorial](https://snrakshith.github.io/saplings/guides/kingsman-oidc/)
- [Gateway and identity integration](https://snrakshith.github.io/saplings/guides/gateway-identity/)

## Management-host authorization utilities

`authorizationCodeClient` generates S256 PKCE authorization URLs and exchanges codes against a fixed HTTPS token endpoint. The host must bind state to the browser, enforce expiry and replay protection, and verify access tokens before trusting identity. `issueManagedCredential` and `managedCredentialDigest` support opaque high-entropy local credentials; only the digest belongs in durable storage. Host policy owns grant scope, expiry and revocation.
