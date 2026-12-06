# Configuration release SOP

## Normal staged release
1. Select the exact project, tenant, environment and application operator. Record the current published revision and immutable digest. Keep a separately authenticated reviewer.
2. Validate the draft against the registered schema and targeting attributes; review the diff, eligibility, fallback and rollback revision. Save and submit. Do not use real credentials in configuration documents.
3. Reviewer independently checks the scope, revision, digest, consumer impact and rollout percentages. Set a future first stage and strictly increasing stage times and percentages. Approve and schedule only with a current authorization resolver and healthy worker.
4. Observe the publication timeline, stage state and application metrics after each stage. A blocked or failed stage is not a successful rollout. Halt further stages on errors or missing evidence. Do not assume client caches are immediately refreshed.
5. Certify an independently reviewed safe prior revision before relying on rollback. Restore as a draft for ordinary changes; revalidate and obtain independent review. Record the resulting revision and evidence.

## Emergency response
- Confirm exact scope and current published revision; emergency disable requires both edit and review permissions. Halt future stages, confirm emergency publication, and disable the feature. Check the new immutable disabled revision and audit event.
- On provider failure, distinguish authoritative publication failure from client fallback. Never claim disable succeeded unless the service confirms it. Critical feature readers must use an explicit disabled fallback and fail-closed mode; force a refresh when possible, and account for the configured cache TTL.
- If the provider is unavailable, activate the independently operated ingress/service containment control, stop rollout and notify the incident owner. Inspect current state when restored; do not blindly retry an uncertain mutation. Never bypass permission, schema or revision fences.
- Emergency rollback requires a current published revision and an independently certified safe target; verify the resulting publication and stage halt. Re-enable only through a new reviewed release.
- Record incident ID, actor, timestamp, scope, old/new revision, provider result, affected consumers and recovery verification. Do not include secret values or raw provider errors.

## Infrastructure operating notes
Governance is opt-in with SAPLINGS_CONSOLE_INFRASTRUCTURE_GOVERNANCE and SAPLINGS_CONSOLE_INFRASTRUCTURE_GOVERNANCE_TOKEN. The host supplies an HTTPS endpoint and exact target/workspace bindings. The broker is trusted to return resource, configuration, quota and dependency checks; only explicit true passes. Configure optional tofu per workspace with absolute binary/cwd/planDirectory and timeoutMs for local fixed-command execution. Use private, dedicated directories, initialized workspaces, restricted service credentials and a single writer. Otherwise the broker must implement the fixed tofu-plan/tofu-apply contract with immutable plan bytes, exclusive locking, exact digest, operation ID fencing and no automatic retries. Plan previews return counts only. A plan expires after 15 minutes. An uncertain result requires manual operator reconciliation; never remove locks or reset state until confirmed. Reference names and paths are metadata, not secret values. Do not place credentials in names or paths. Live cloud, Infisical and broker acceptance remain separate.
