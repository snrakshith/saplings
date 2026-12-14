# Iterations 8–9 — engineering acceptance

Scope: C02-07/08, C03-01/07/08 and C08 qualification evidence. This increment is part of PR #149, not a separate application.

| Workflow | Original source | Native destination | Acceptance |
| --- | --- | --- | --- |
| Customer ticket projection | support-rules.mjs | support/customer-portal.ts | explicit active viewer binding; no internal messages; cross-customer denial; revocation |
| Team roles | developer-teams.ts | governance/team-rules.ts, teams.ts | scope, tenant membership, revision, independent transfer |
| Project grants | managed-grants.ts | governance/teams.ts | expiry, revocation, existing role ceiling; governance endpoints only |
| Quality scorecards | scorecards.ts, scorecard-measurements.ts, scorecard-assessment.ts | governance/scorecards.ts | canonical input, signed tenant-bound artifact, independent policy approval, unknown/stale/untrusted evidence |
| Storage | runtime/storage/native-broker.mjs | governance/storage.ts | reservation quota, exact bytes/digest, scope, independent version-bound deletion |
| Acceptance | original rules and native integration | tests/governance-rules.test.mjs, tests/integration/governance-acceptance.test.mjs | unit and real Mongo tests |

Run from sap: npm ci; npm run typecheck; npm test; npm run build; npm run test:mongo with disposable replica set; npm run test:browser. Existing SAP Qualification is the authoritative pipeline. The earlier commit 20968d1 passed run 49221209091. No repository CI/DevSecOps suppression, no source deletion, no production side effects.

Limitations: customer portal requires an existing tenant viewer; not public customer onboarding. Grants do not modify existing delivery/admin authorization. Team delegated role metadata does not itself grant access. Storage is bounded Mongo, not S3 or the original signed URL broker. Scorecards are advisory, support structured measurements only and do not attest a production release. Original release checklist code is copied but not wired to release head. External observability, full original editor/portal parity and remaining platform migrations still need qualification. C03-07 moves from Planned to Partial; no broad acceptance item is claimed complete without parity.
