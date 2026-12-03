# Saplings application templates

Actual category source and tests are in the lowercase category directories. Shared monorepo files live in `_shared/`. The generator composes `apps/api`, optionally `apps/web` or `apps/mobile`, and `packages/domain`. API-only uses the same layout.

| Category | Layout | Implemented local behavior |
| --- | --- | --- |
| b2b-saas | web | Organization seat quote |
| b2c-saas | web | Checkout quote and discount |
| ai-saas | web | Local extractive summary and output budget |
| project-management | web | Project creation with estimate and priority |
| api-as-a-service | api | SDK usage metering and replay protection |
| enterprise-saas | web | Governance retention request intake |
| white-label-saas | web | Custom domain and branding draft |
| mobile-saas | mobile | Native Android/iOS task capture |
| data-analytics-saas | web | Validated dataset and aggregate report |
| internal-enterprise-tools | web | Internal request and approval threshold |

Generate with `sapling templates list` and `sapling create --template b2b-saas --name acme --path ./acme --confirm`. MCP and console share this generator. Set random demo credentials before starting. Existing `starter/scaffolds/project-management` remains available for the richer provider/deployment reference. Do not expose local memory-store apps to production.
