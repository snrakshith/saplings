# @saplings/remote-config

Versioned application JSON with review, publication, and tenant-scoped reads.

## Server setup

Install `@saplings/remote-config` in the application API. Construct the service once with a transactional store, trusted scopes, and registered document validators. The Saplings SDK's InMemoryStore supports local testing. DrizzleStore uses PostgreSQL row-level security and tenant transactions for durable operation.

```ts
import { createRemoteConfig } from '@saplings/remote-config';

const config = createRemoteConfig({
  store,
  publicTenantId: 'project-wide',
  definitions: {
    welcome: {
      audience: 'public',
      validate: (value) =>
        Object.keys(value).length === 1 && typeof value.message === 'string',
    },
    workspace: {
      audience: 'signed-in',
      validate: (value) =>
        Object.keys(value).length === 1 && typeof value.message === 'string',
    },
  },
});
```

Resolve `projectId`, `tenantId`, `environment`, `actorId`, and permissions on the application backend. Provide `config:edit` to authors, `config:review` to reviewers, and `config:read` to operators viewing history. Grant project-wide public document access separately in the HTTP adapter. The application verifies signed-in reads and chooses the public partition for anonymous reads.

## Draft and publish

Call `saveDraft(actor, key, value, expectedLatest)` with revision 0 for a new document. Submit the returned revision and approve it to publish atomically. `reject` records a decision. `restore` copies a previously published revision into a draft, with the current revision as its conflict check. Use `history` for the editor and review queue. Workflow identities can receive edit permission and submit drafts for human review.

The default review policy permits self-approval in development and requires a different actor in staging and production. Set `reviewPolicy` to `operator`, `distinct-reviewer`, or an environment map in application configuration. Keep the operator policy and validators outside editable documents. Browser-facing config should contain client-visible settings. Store credentials in the application's secret provider.

## Consume published values

Return the SDK's published value, revision, and ETag from the application HTTP adapter. For React, create a reader per session and workspace, and reset it on logout or scope changes.

```ts
import { createConfigReader } from '@saplings/remote-config/browser';

const config = createConfigReader('/api/config/workspace', { message: 'Welcome' });
const current = await config.read();
console.log(current.message);
```

Revalidate every 30 seconds by default. The reader uses a scoped cached value for a transient failure and the app default until the first publication. A private read needs an authenticated application session.

## Publish a controlled configuration change

1. Register a definition and validate every draft on the server. Keep public and signed-in documents separate and never put credentials in a publicly readable configuration.
2. An author saves a draft, submits it for review, and a different authorized reviewer approves the exact revision. Clients read only published values; retain the revision for troubleshooting.
3. Use a transactional persistent store for deployment; derive project, environment and tenant from trusted server context. Keep staging and production scopes independent.
4. Test invalid documents, stale revisions, self-review restrictions, unauthorized reads and restoring a previously published value. See the [Starter walkthrough](https://github.com/snrakshith/saplings/blob/main/starter/README.md#try-remote-config-and-miner).

## Hands-on tutorials

- [Remote Config and experiments tutorial](https://snrakshith.github.io/saplings/guides/config-experiments/)

## Native release policies

Import evaluateRollout and releaseSupported from @saplings/remote-config/browser. Use a stable non-secret subject and an enabled flag, integer percentage and minimum version. Disabling the policy rolls back a feature without changing the binary. This is presentation policy, not authorization or store distribution.


## Configuration governance and rollout preview

Definitions may register a host-owned, versioned scalar schema, for example:

```ts
const feature = {
  audience: 'signed-in',
  schema: {
    version: 1,
    owner: 'platform',
    namespace: 'private',
    fields: { enabled: { type: 'boolean', required: true } },
  },
  validate: (value) => typeof value.enabled === 'boolean',
} satisfies Definition;
```

The owner is descriptive host metadata, not an authorization grant. Public schemas must declare the public namespace; signed-in schemas must declare private. Drafts capture a schema snapshot. Removing fields, changing their type or owner/namespace, adding required fields, or changing a schema without advancing its version blocks a typed draft or publication; additive optional fields can advance the version. Changing a schema while a review is pending requires rejection and redrafting. Older untyped published revisions remain readable; pending untyped revisions must be rejected and redrafted when switching to a typed definition. Intentional breaking schema migrations require a separate migration workflow.

All newly saved and submitted/approved documents reject common secret-like field names and credential patterns; this is a conservative heuristic rather than a complete secret scanner. Existing published values are not retroactively sanitized. Keep secrets and raw credentials in the host secret provider, not in config. Existing documents containing flagged keys may need migration before new publication.

Use `describe(actor,key)`, `search(actor,key,revision,query)` and `exportRevision(actor,key,revision)` under the current read grant. Exports include the exact scope, revision, schema version and SHA-256 content digest; this digest detects accidental edits, not malicious forgery or provenance. Treat private exports as sensitive. `reviewImport(actor,key,snapshot)` requires edit authority and exact scope/version/digest validation, returns validated content for a normal new draft, and never writes or publishes. No cross-environment promotion is implied.

Register a rollout document with `{enabled:true,percentage:25,minimumVersion:'1.0.0',rules:[{attribute:'plan',equals:'pro',effect:'allow'},{attribute:'blocked',equals:true,effect:'deny'}]}`. Use `previewTargeting` to validate a proposed policy and `previewRollout(actor,key,revision,fixtureSubject,version,traits)` to evaluate a stored revision without mutation. The package reuses its existing release/percentage evaluator and salts the subject bucket with exact tenant/project/environment/document scope. Disabled/version-ineligible rules fail closed; matching deny precedes allow and then the percentage bucket. Preview is a feature-presentation decision, never an authorization grant. The host must resolve the actor from verified identity. Live flag consumption, cohort integration, scheduled publication and emergency kill-switch execution are separate work.

For feature readers that must fall back on failed revalidation, pass `{failClosed:true, parse: validator}` to `createConfigReader` and supply an explicitly safe default. Cached values may still be served until the configured refresh interval or a forced revalidation. The default existing browser reader retains its previous stale-on-transient-error behavior. The platform-neutral scoped reader already returns fallback on failed fetch/parse. Reader reset fences responses from the prior scope. Restore now accepts an optional expected published revision in addition to latest revision; Console supplies both to reject stale publish/restore races.

The isolated acceptance suite covers 16 scenarios using the canonical config package and a transactional SQLite fixture. Full Starter HTTP and Console browser acceptance are not executed by this batch.
