# Adapter onboarding SOP (IDP-11-048)

1. Confirm installed package version, adapter registration and intended project / tenant / environment. Planned entries are not runtime capabilities.
2. Create the draft with the exact registered binding keys and `env:VARIABLE` or `host:reference` values. Do not paste credentials, raw URLs or secret values. Use an editor account.
3. Review the stored canonical configuration, revision and digest using an independent operator. Approval is not deployment.
4. Probe using the trusted host. Record request ID, revision, timestamp, mode and duration. Empty search results are healthy; failures and expired observations are not proof of readiness.
5. Use deterministic fixture failures and timeouts; confirm degraded state and fresh recovery evidence. Revoke, then verify subsequent probes and host invocations are denied. Test a foreign project and a separate tenant.
6. Keep fixture and live evidence separate. For AI, reconcile ambiguous reservations independently, never automatically retry a dispatched call, and use only compatible host-configured fallback before dispatch. Cost estimates require a trusted rate card.
7. Record exact version, scope, audit references, acceptance results and any unverified external behavior. Rotate secret references via a new revision; never reuse an expired approval.
