# Siza domain consolidation and setup

Historical baseline PR head: `60491d1a2cd89b70bfd042ebdff5c3d9a85a613e`. The earlier consolidation relocated all 179 tracked Siza files, including 132 Markdown documents, with no path collisions. Original documents are preserved byte-for-byte. Entry points and the shared workspace manifest are adapted for integration. The governance stylesheet is scoped to its embedded view; identical workspace definitions are deduplicated. All original Markdown documents remain byte-for-byte unchanged. The two UI components are extracted into App.tsx so Siza can render them under its existing root. No new business workflows, authentication or production readiness are claimed.

## Current layout and setup

- Business Suite: `ui/src/business-suite`, `server/domains/business-suite`, `docs/domains/business-suite`.
- Governance is part of Business Suite: `ui/src/business-suite/governance`, `server/domains/business-suite/apps`, `server/domains/business-suite/packages`, `docs/domains/business-suite/governance`. Consent and compliance APIs, SDKs, contracts and database use the Business Suite pnpm workspace. Governance infrastructure is under `server/domains/business-suite/infra/governance`.
- From `apps/siza`, run `npm run install:all` (requires pnpm), `npm run build`, `npm start`; use `npm run dev:ui` for Vite development. The original standalone UI manifests and entry files are intentionally retired and recoverable from Git history; the main UI uses Siza's single build. See [UI source consolidation](../UI_SOURCE_CONSOLIDATION.md). Root pnpm workspace does not include the standalone Business Suite workspace; Siza installs that workspace once.
- Business Suite: start PostgreSQL using `server/domains/business-suite/infra/docker-compose.yml` or provision a separate database. Copy its .env.example to `server/domains/business-suite/apps/api/.env`, set DATABASE_URL and a strong JWT_SECRET, then from that API directory run `npm run db:push`. Alternatively use SIZA_BUSINESS_SUITE_DATABASE_URL and SIZA_BUSINESS_SUITE_JWT_SECRET in the gateway environment (schema setup still needs DATABASE_URL). UI: /business-suite; API: /business-suite/api; health: /business-suite/health. Original signed-JWT and tenant scoping are unchanged.
- Governance: only with synthetic local data. Provision a separate governance database (the two original Compose files both bind 5432, so do not start them simultaneously without assigning different ports). From `server/domains/business-suite`, install with pnpm; configure DATABASE_URL for database generation/migration and both API processes via their own .env files or SIZA_CONSENT_DATABASE_URL and SIZA_COMPLIANCE_DATABASE_URL. Run `pnpm db:generate` and `pnpm db:migrate` using the configured database URL. Set SIZA_ENABLE_DEV_GOVERNANCE=1 only for a local, loopback-bound, non-production gateway; never expose through a reverse proxy or tunnel. Governance endpoints otherwise return 503. The original tenant-header development authentication is not production safe. UI: /business-suite/governance (choose ConsentOS or ComplianceOS in the Business Suite sidebar); endpoints: /business-suite/governance/consent/v1 and /business-suite/governance/compliance/v1. Governance Compose and example environment are in infra/governance relative to Business Suite. The original APIs remain distinct child processes, consistent with Siza's existing gateway architecture.
- Original documentation and examples describe standalone paths and ports; use the above mappings rather than treating historical commands as current. No old document was deleted or rewritten.
- Validation: compare Git blobs against this inventory, run `npm test` in Siza, then install/build/typecheck and exercise UI, JWT routes and database operations. Runtime verification is required before merge.

## Original-to-current tracked file inventory


The inventory below is the historical consolidation record, preserved without rewriting original blob evidence. Its `platforms/loki/` destination prefix now resolves to `apps/siza/`; relative paths are unchanged except for explicitly renamed Siza entry points. Later changes may supersede the original blob SHAs. Former `ui/domains/` paths are mapped to active source or explicitly retired in [the UI move inventory](../ui-source-moves.json).

| Original repository path | Current repository path | Original blob SHA | Treatment |
| --- | --- | --- | --- |
| `apps/siza/.env.example` | `platforms/loki/server/domains/business-suite/.env.example` | `5106f23e2a7bee8b59f3cec259ba3e623e770ae8` | Unchanged |
| `apps/siza/README.md` | `platforms/loki/docs/domains/business-suite/README.md` | `c3002f06ba1e9bed3111da857bb3be1b861bcd7b` | Unchanged |
| `apps/siza/apps/api/drizzle.config.ts` | `platforms/loki/server/domains/business-suite/apps/api/drizzle.config.ts` | `11ecba36ad25a82b769cb74aaf38284b898f94c2` | Unchanged |
| `apps/siza/apps/api/package.json` | `platforms/loki/server/domains/business-suite/apps/api/package.json` | `17c21cafaf6cd7c20beb965d18f6605e035376bf` | Unchanged |
| `apps/siza/apps/api/src/business-routes.ts` | `platforms/loki/server/domains/business-suite/apps/api/src/business-routes.ts` | `55327bd328dbd38b308d59a6b703086fc23a9634` | Unchanged |
| `apps/siza/apps/api/src/business-schema.ts` | `platforms/loki/server/domains/business-suite/apps/api/src/business-schema.ts` | `ffea6e6c7484df66998b6910e2979f65257240ba` | Unchanged |
| `apps/siza/apps/api/src/index.ts` | `platforms/loki/server/domains/business-suite/apps/api/src/index.ts` | `80e3dfde430daafca5f4f212f9a18878e675b1d6` | Entry point adapted |
| `apps/siza/apps/api/src/schema.ts` | `platforms/loki/server/domains/business-suite/apps/api/src/schema.ts` | `8355f4c11dc62d0e8108584fb43ca0c5bed15a98` | Unchanged |
| `apps/siza/apps/api/tsconfig.json` | `platforms/loki/server/domains/business-suite/apps/api/tsconfig.json` | `2cb517204c3edc578945c5765efa78c18f3c499c` | Unchanged |
| `apps/siza/apps/web/index.html` | `platforms/loki/ui/domains/business-suite/index.html` | `8939717d0329bd846e8a538e8b551000999715ee` | Unchanged |
| `apps/siza/apps/web/package.json` | `platforms/loki/ui/domains/business-suite/package.json` | `976e6f2b24910961ecd3c1e5596f88f6c89948ed` | Unchanged |
| `apps/siza/apps/web/src/main.tsx` | `platforms/loki/ui/domains/business-suite/src/main.tsx` | `76f07f8196d494875ed451eab78eb7bf45bed248` | Entry point adapted |
| `apps/siza/apps/web/src/style.css` | `platforms/loki/ui/domains/business-suite/src/style.css` | `01e56d9a6820dff312c47df80f0ff70efe8c6957` | Unchanged |
| `apps/siza/apps/web/src/workspace-config.json` | `platforms/loki/ui/domains/business-suite/src/workspace-config.json` | `8a5ed472e4e41f4b906127dd11fab19f75e865ae` | Unchanged |
| `apps/siza/apps/web/tsconfig.json` | `platforms/loki/ui/domains/business-suite/tsconfig.json` | `8697f2004d284bf1efaa6ff80b181d591cddfac9` | Unchanged |
| `apps/siza/docs/ARCHITECTURE.md` | `platforms/loki/docs/domains/business-suite/ARCHITECTURE.md` | `c3153d2c234af5d73370646fd93798d1e92e3137` | Unchanged |
| `apps/siza/docs/CLOUD_CAPABILITY_AUDIT.md` | `platforms/loki/docs/domains/business-suite/CLOUD_CAPABILITY_AUDIT.md` | `91a61da68aafdbc4cc78c73bd4e14a0f668578c9` | Unchanged |
| `apps/siza/docs/DOMAIN_EVENTS.md` | `platforms/loki/docs/domains/business-suite/DOMAIN_EVENTS.md` | `0c46b2e4a8af438deed22e4ea35f114644a20253` | Unchanged |
| `apps/siza/docs/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/GAPS_IMPROVEMENTS.md` | `ad3b7fa684f0923f35b5448e51a73c2d735cad36` | Unchanged |
| `apps/siza/docs/HLD.md` | `platforms/loki/docs/domains/business-suite/HLD.md` | `540f3ec4dd72bcacf269e08b256976e72d0c96c5` | Unchanged |
| `apps/siza/docs/IMPLEMENTATION_MATRIX.md` | `platforms/loki/docs/domains/business-suite/IMPLEMENTATION_MATRIX.md` | `b6d9212d5aeddaaf0176faba3c415a5cceef93b9` | Unchanged |
| `apps/siza/docs/LLD.md` | `platforms/loki/docs/domains/business-suite/LLD.md` | `301dde17c59fcef0b67f144dbba6c01566985f3e` | Unchanged |
| `apps/siza/docs/PRD.md` | `platforms/loki/docs/domains/business-suite/PRD.md` | `a94c125963e4e259f283493b868e6f5dbf18995f` | Unchanged |
| `apps/siza/docs/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/QUICK_START.md` | `83a1e6b0cb5cc54524c9b0a888261018d6edc630` | Unchanged |
| `apps/siza/docs/SOURCES.md` | `platforms/loki/docs/domains/business-suite/SOURCES.md` | `2d20c94cc221bc18992339616dcb118ab11add0c` | Unchanged |
| `apps/siza/docs/TRANSACTIONAL_WORKFLOWS.md` | `platforms/loki/docs/domains/business-suite/TRANSACTIONAL_WORKFLOWS.md` | `d4b0d3c9c6e75932ad1c43938dc033bb36828309` | Unchanged |
| `apps/siza/docs/UI_ARCHITECTURE.md` | `platforms/loki/docs/domains/business-suite/UI_ARCHITECTURE.md` | `e9521816d0a2386a4f5bbff6e9e43b5ff0a129ed` | Unchanged |
| `apps/siza/docs/modules/AssetOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/AssetOS/GAPS_IMPROVEMENTS.md` | `4225705ade5b9dd528e6896d713374e38bee21b5` | Unchanged |
| `apps/siza/docs/modules/AssetOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/AssetOS/HLD.md` | `b5db52703ac24c45f2071967a346a09921bd27fe` | Unchanged |
| `apps/siza/docs/modules/AssetOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/AssetOS/LLD.md` | `72114114669e3cad22e893f6c5e67a02fc6ea184` | Unchanged |
| `apps/siza/docs/modules/AssetOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/AssetOS/PRD.md` | `20d5809045c5d8086a887bd87bdb37f2b9d8be71` | Unchanged |
| `apps/siza/docs/modules/AssetOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/AssetOS/QUICK_START.md` | `9ce0cf7e8dc2985375ac69ae5819eca852f9a3d4` | Unchanged |
| `apps/siza/docs/modules/CRM/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/CRM/GAPS_IMPROVEMENTS.md` | `2e0ef40b651b31f9f5a5a1ba8d76af5405380161` | Unchanged |
| `apps/siza/docs/modules/CRM/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/CRM/HLD.md` | `8559ab107a3a6c7285a7e0a31dd334414ee3d1e2` | Unchanged |
| `apps/siza/docs/modules/CRM/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/CRM/LLD.md` | `7c241d90f206f9b854e20bfdeb5537e08dddae80` | Unchanged |
| `apps/siza/docs/modules/CRM/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/CRM/PRD.md` | `da4631c3da9fc8e66872a5afe401d3e5ecf42cd1` | Unchanged |
| `apps/siza/docs/modules/CRM/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/CRM/QUICK_START.md` | `6fe5130dd0b8345558d582d0f2f6f5e9700299ee` | Unchanged |
| `apps/siza/docs/modules/CareOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/CareOS/GAPS_IMPROVEMENTS.md` | `4d5a5fc1fa5ce07a448dfd0e8c367293858f3c30` | Unchanged |
| `apps/siza/docs/modules/CareOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/CareOS/HLD.md` | `fb03c355fc7591b442c0d9734aa232ee6c068fa8` | Unchanged |
| `apps/siza/docs/modules/CareOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/CareOS/LLD.md` | `0ef09bba4733ff7b95db4f550f7992aba5c30786` | Unchanged |
| `apps/siza/docs/modules/CareOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/CareOS/PRD.md` | `aa1aecdfb0777a16b864d09ef75471cc49dc6282` | Unchanged |
| `apps/siza/docs/modules/CareOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/CareOS/QUICK_START.md` | `b849fe3731ee9bdbe8edf2c433081733ab6d56ff` | Unchanged |
| `apps/siza/docs/modules/FinanceOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/FinanceOS/GAPS_IMPROVEMENTS.md` | `98bbf772ab0302e05b3536cb9094f510b8f6a7e0` | Unchanged |
| `apps/siza/docs/modules/FinanceOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/FinanceOS/HLD.md` | `e398033a06a270469f18c304fb76101aaf90c2db` | Unchanged |
| `apps/siza/docs/modules/FinanceOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/FinanceOS/LLD.md` | `eee4ceea16b0f516876dc34d09b4e56c90b2275e` | Unchanged |
| `apps/siza/docs/modules/FinanceOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/FinanceOS/PRD.md` | `def9bbf665dcd0192faf85630b5867922bfbc066` | Unchanged |
| `apps/siza/docs/modules/FinanceOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/FinanceOS/QUICK_START.md` | `7cab7097cc1860d5c93aff31cdfeee4baec761f8` | Unchanged |
| `apps/siza/docs/modules/GrowthOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/GrowthOS/GAPS_IMPROVEMENTS.md` | `b702ab4f06d3448cce3b4a27a1d10f4682632bbc` | Unchanged |
| `apps/siza/docs/modules/GrowthOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/GrowthOS/HLD.md` | `b60f5f15141b22d3bd5b3fd02bab986af473f937` | Unchanged |
| `apps/siza/docs/modules/GrowthOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/GrowthOS/LLD.md` | `b10cdc6512cb6abda29941c6c4c66fe292f18941` | Unchanged |
| `apps/siza/docs/modules/GrowthOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/GrowthOS/PRD.md` | `3be29f95295dbdba64962beb413615dba770b3ab` | Unchanged |
| `apps/siza/docs/modules/GrowthOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/GrowthOS/QUICK_START.md` | `222ac5e455d60609d67b8171d8f2df3848819dfd` | Unchanged |
| `apps/siza/docs/modules/InsightOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/InsightOS/GAPS_IMPROVEMENTS.md` | `32af604bacaf2d1c998f0aeb864edb68489c5d8d` | Unchanged |
| `apps/siza/docs/modules/InsightOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/InsightOS/HLD.md` | `7ebecd9db402b3cfadccc83b72f6b3ffe3feb548` | Unchanged |
| `apps/siza/docs/modules/InsightOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/InsightOS/LLD.md` | `e25626e5e339f87b35112225c0d3ebc427d0dcec` | Unchanged |
| `apps/siza/docs/modules/InsightOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/InsightOS/PRD.md` | `1089f6f9e05cffea79ac5b8fa9689e6d8c1fd1ec` | Unchanged |
| `apps/siza/docs/modules/InsightOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/InsightOS/QUICK_START.md` | `30feb0922845a032de5b0d925e36a7397e5ee97f` | Unchanged |
| `apps/siza/docs/modules/KnowledgeOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/KnowledgeOS/GAPS_IMPROVEMENTS.md` | `9bcd8215800519b07ef0fb0ea004204888f85d63` | Unchanged |
| `apps/siza/docs/modules/KnowledgeOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/KnowledgeOS/HLD.md` | `6821e1a6bf6faff00546ca27fb48320d346eb0a2` | Unchanged |
| `apps/siza/docs/modules/KnowledgeOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/KnowledgeOS/LLD.md` | `115fdddc2b39441a852fa3fd1f9b3b3a7bcfd298` | Unchanged |
| `apps/siza/docs/modules/KnowledgeOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/KnowledgeOS/PRD.md` | `247ca688280ef881b9fb571cb9d08259a1198449` | Unchanged |
| `apps/siza/docs/modules/KnowledgeOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/KnowledgeOS/QUICK_START.md` | `1a254da755d603e50f4bf5620ea108c9495d539f` | Unchanged |
| `apps/siza/docs/modules/LegalOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/LegalOS/GAPS_IMPROVEMENTS.md` | `2c618694c261249475ef9b478df5a0cc01ccc75e` | Unchanged |
| `apps/siza/docs/modules/LegalOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/LegalOS/HLD.md` | `b799adf1010bfcb8bda57d1946141f5b41efb60e` | Unchanged |
| `apps/siza/docs/modules/LegalOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/LegalOS/LLD.md` | `8abc5c4df3fdb9004151b4ba68c66bcfacf216ca` | Unchanged |
| `apps/siza/docs/modules/LegalOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/LegalOS/PRD.md` | `885943c0ddba2c32667af60f77881ce1f48c1b7e` | Unchanged |
| `apps/siza/docs/modules/LegalOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/LegalOS/QUICK_START.md` | `1896fb536903f22d1c8b359b2f27d6ae603ba5cd` | Unchanged |
| `apps/siza/docs/modules/Marketing/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/Marketing/GAPS_IMPROVEMENTS.md` | `b31e52b6990afb9dc95b69b671647c4a1c253222` | Unchanged |
| `apps/siza/docs/modules/Marketing/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/Marketing/HLD.md` | `4136924bb1019a02fb42b1d4979eb88a9eef946f` | Unchanged |
| `apps/siza/docs/modules/Marketing/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/Marketing/LLD.md` | `c1bffecf60e78e64317842692b51f71b16a7633e` | Unchanged |
| `apps/siza/docs/modules/Marketing/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/Marketing/PRD.md` | `4cf6e01dc30deb1e74bd1f1ee1481bf093437822` | Unchanged |
| `apps/siza/docs/modules/Marketing/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/Marketing/QUICK_START.md` | `c110d737f03a4b21f9e7f326b6bec9b8140316da` | Unchanged |
| `apps/siza/docs/modules/PartnerOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/PartnerOS/GAPS_IMPROVEMENTS.md` | `889291cf30ed2684981b16389f44ca47126778b2` | Unchanged |
| `apps/siza/docs/modules/PartnerOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/PartnerOS/HLD.md` | `704ca9729c5430009e0507cd98b46ee4e7e5b8c6` | Unchanged |
| `apps/siza/docs/modules/PartnerOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/PartnerOS/LLD.md` | `8edd61858edcd4cc97c0cc2eb6843669305f18a2` | Unchanged |
| `apps/siza/docs/modules/PartnerOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/PartnerOS/PRD.md` | `3de4b1c441e4fc0c0fcd849d9852efe8b787d58d` | Unchanged |
| `apps/siza/docs/modules/PartnerOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/PartnerOS/QUICK_START.md` | `fd9aa6e54b9352669112b7f46ca6f87b240c0c4a` | Unchanged |
| `apps/siza/docs/modules/PeopleOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/PeopleOS/GAPS_IMPROVEMENTS.md` | `d02c41a9da87538914d4bf5548a7ff2e8b33ee8a` | Unchanged |
| `apps/siza/docs/modules/PeopleOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/PeopleOS/HLD.md` | `c8ee63e29de39f58677e78da203dd242c67125b5` | Unchanged |
| `apps/siza/docs/modules/PeopleOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/PeopleOS/LLD.md` | `d73f484d4ffec7598a453914031c003f15051451` | Unchanged |
| `apps/siza/docs/modules/PeopleOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/PeopleOS/PRD.md` | `2b8609172c50e09f7bf778e699039a05f15adc5d` | Unchanged |
| `apps/siza/docs/modules/PeopleOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/PeopleOS/QUICK_START.md` | `15b7b4bf5eba29731ba88bbeca258850febe1713` | Unchanged |
| `apps/siza/docs/modules/ProcureOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/ProcureOS/GAPS_IMPROVEMENTS.md` | `9047518907431e0dcc2a0e321d56eabce773913c` | Unchanged |
| `apps/siza/docs/modules/ProcureOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/ProcureOS/HLD.md` | `67134078cd1ecf58c56a5d82059764bb020010e0` | Unchanged |
| `apps/siza/docs/modules/ProcureOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/ProcureOS/LLD.md` | `2d76f83b3cade292ba22966ad196da5e2f14d9a5` | Unchanged |
| `apps/siza/docs/modules/ProcureOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/ProcureOS/PRD.md` | `a75d8ed89cbe32a66bc8c24c81f0f58b06ad2138` | Unchanged |
| `apps/siza/docs/modules/ProcureOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/ProcureOS/QUICK_START.md` | `2cca76af4efe6d27d3a6d4cf94a5c505a6bb60a5` | Unchanged |
| `apps/siza/docs/modules/ProductOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/ProductOS/GAPS_IMPROVEMENTS.md` | `f131d5b84098f85e3f9b844ff2204b0696f130e9` | Unchanged |
| `apps/siza/docs/modules/ProductOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/ProductOS/HLD.md` | `63f8d421e0d3603117f4d64af261125bfb167cd6` | Unchanged |
| `apps/siza/docs/modules/ProductOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/ProductOS/LLD.md` | `ec8c5dd2ebe943c148755cdd0fd911594cb7ae17` | Unchanged |
| `apps/siza/docs/modules/ProductOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/ProductOS/PRD.md` | `31d0acdf8e85e5bcd34f3bf18a9b508fb6a6fe86` | Unchanged |
| `apps/siza/docs/modules/ProductOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/ProductOS/QUICK_START.md` | `bf7d24bd92ae753cb46003fb5fa7f0aa16c513bb` | Unchanged |
| `apps/siza/docs/modules/ProjectOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/ProjectOS/GAPS_IMPROVEMENTS.md` | `f8c1e6056b4e29bb4a18b8cf91b0bff1825f3a7d` | Unchanged |
| `apps/siza/docs/modules/ProjectOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/ProjectOS/HLD.md` | `c621e8db41dffcdc7485d2f9dcab038e948147db` | Unchanged |
| `apps/siza/docs/modules/ProjectOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/ProjectOS/LLD.md` | `8cde57efc62a15b561bb9712e6492a77d6bd94bc` | Unchanged |
| `apps/siza/docs/modules/ProjectOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/ProjectOS/PRD.md` | `f108cdedafa8b215915e49294c738dcda3980f2c` | Unchanged |
| `apps/siza/docs/modules/ProjectOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/ProjectOS/QUICK_START.md` | `19b85f3b665e0d0f01a1de24fee543eede19f1ef` | Unchanged |
| `apps/siza/docs/modules/RevenueOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/RevenueOS/GAPS_IMPROVEMENTS.md` | `6b0aa9aaeb67c5b3da15a1afdeb2297c0492fd7d` | Unchanged |
| `apps/siza/docs/modules/RevenueOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/RevenueOS/HLD.md` | `30c9c7e5def543dd20f1836dfcbdee9e1e6ac263` | Unchanged |
| `apps/siza/docs/modules/RevenueOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/RevenueOS/LLD.md` | `cb75c6e7736a078d4c37cd46045d67e01adbafd6` | Unchanged |
| `apps/siza/docs/modules/RevenueOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/RevenueOS/PRD.md` | `ee87601747c705e32aa2d5bb7bb7c184a7517e4f` | Unchanged |
| `apps/siza/docs/modules/RevenueOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/RevenueOS/QUICK_START.md` | `e67c967a900b36bdfe89710c881db5aefe9c8d10` | Unchanged |
| `apps/siza/docs/modules/ServiceOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/ServiceOS/GAPS_IMPROVEMENTS.md` | `fd98113a0ef117f57446717d8f22e17ccdf4be4e` | Unchanged |
| `apps/siza/docs/modules/ServiceOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/ServiceOS/HLD.md` | `9ec4eb24d4ae37bb41b136c74c626e2ee91eee00` | Unchanged |
| `apps/siza/docs/modules/ServiceOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/ServiceOS/LLD.md` | `6110c614e5a7c8252523d1860768929292d18918` | Unchanged |
| `apps/siza/docs/modules/ServiceOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/ServiceOS/PRD.md` | `9c525730fdabff98fa6a17495113a78f802b96e9` | Unchanged |
| `apps/siza/docs/modules/ServiceOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/ServiceOS/QUICK_START.md` | `c4801d0a435296dd7209bf3e3801b1e168fff4c7` | Unchanged |
| `apps/siza/docs/modules/SpendOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/SpendOS/GAPS_IMPROVEMENTS.md` | `61e9dbd9d3cd03a736070f40c049876c43e88e86` | Unchanged |
| `apps/siza/docs/modules/SpendOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/SpendOS/HLD.md` | `fd8af2b4565893a0ee1329c4c2990374015ab2ee` | Unchanged |
| `apps/siza/docs/modules/SpendOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/SpendOS/LLD.md` | `c5b8700a1440998d2963b45081b1a664ee2523bf` | Unchanged |
| `apps/siza/docs/modules/SpendOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/SpendOS/PRD.md` | `7ae464f171c338c29f4df8400ff44f92bfa0a4f5` | Unchanged |
| `apps/siza/docs/modules/SpendOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/SpendOS/QUICK_START.md` | `3dc3fa7b6ff5192c424a2d39c9048c2201e529ad` | Unchanged |
| `apps/siza/docs/modules/SuccessOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/SuccessOS/GAPS_IMPROVEMENTS.md` | `956baa89f42b37d4b74b038c7923d510f4521f2e` | Unchanged |
| `apps/siza/docs/modules/SuccessOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/SuccessOS/HLD.md` | `fc717d8ae7cc70016dd48f5c08d2e21ec8e8f428` | Unchanged |
| `apps/siza/docs/modules/SuccessOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/SuccessOS/LLD.md` | `db985d8bc5714dda7b3170b5ec5f40bae78e3f70` | Unchanged |
| `apps/siza/docs/modules/SuccessOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/SuccessOS/PRD.md` | `b90b591b9a8f1d32a9e85f8268eefa51fa74a501` | Unchanged |
| `apps/siza/docs/modules/SuccessOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/SuccessOS/QUICK_START.md` | `5a7ada35f2c44797e096700b268ec0da7b00edaa` | Unchanged |
| `apps/siza/docs/modules/TalentOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/TalentOS/GAPS_IMPROVEMENTS.md` | `d620796cb850da9b02cd753ccbacccd63547ec86` | Unchanged |
| `apps/siza/docs/modules/TalentOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/TalentOS/HLD.md` | `27e6429040273c726838282cf996ba311373b990` | Unchanged |
| `apps/siza/docs/modules/TalentOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/TalentOS/LLD.md` | `b93e9a22ac77b89e754813412337557f9830ebe7` | Unchanged |
| `apps/siza/docs/modules/TalentOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/TalentOS/PRD.md` | `5c212ff9e2ad0a71d0b81a3788734831ba9000b4` | Unchanged |
| `apps/siza/docs/modules/TalentOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/TalentOS/QUICK_START.md` | `b6a949e1c02ef90f855da64e4f1a7f97d221c108` | Unchanged |
| `apps/siza/docs/modules/TrustOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/TrustOS/GAPS_IMPROVEMENTS.md` | `8e9e80cec6671dd3e94a1f9c949da8ca0de5a711` | Unchanged |
| `apps/siza/docs/modules/TrustOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/TrustOS/HLD.md` | `07049b564a463e4d55bf6deac72511a282b9d516` | Unchanged |
| `apps/siza/docs/modules/TrustOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/TrustOS/LLD.md` | `12e6ca4bd99c023be9dd378bd43ea48791df15ae` | Unchanged |
| `apps/siza/docs/modules/TrustOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/TrustOS/PRD.md` | `4cc7b96b8a62858d68bcf5d5c2b8def892db4fe4` | Unchanged |
| `apps/siza/docs/modules/TrustOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/TrustOS/QUICK_START.md` | `9dbfec5269a6191cf4117b5ee4d207ee3d240405` | Unchanged |
| `apps/siza/docs/modules/WorkOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/WorkOS/GAPS_IMPROVEMENTS.md` | `1b18929a8674391baa6135ef4e4989822d6ed3a4` | Unchanged |
| `apps/siza/docs/modules/WorkOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/WorkOS/HLD.md` | `4263e9cd7e6277d0cddfe439196b2523fe0cffee` | Unchanged |
| `apps/siza/docs/modules/WorkOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/WorkOS/LLD.md` | `8c47d7a01a16bf95210b083320ef34c33c28472e` | Unchanged |
| `apps/siza/docs/modules/WorkOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/WorkOS/PRD.md` | `3e44c39a06b0a2fcb6f503af7c85a5c6595afd2a` | Unchanged |
| `apps/siza/docs/modules/WorkOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/WorkOS/QUICK_START.md` | `820ba004050415c3d37044e04b6a967a62e3c224` | Unchanged |
| `apps/siza/docs/modules/WorkforceOS/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/modules/WorkforceOS/GAPS_IMPROVEMENTS.md` | `47dcf1a0246229f4c557aee6fd1657d9f79ec64d` | Unchanged |
| `apps/siza/docs/modules/WorkforceOS/HLD.md` | `platforms/loki/docs/domains/business-suite/modules/WorkforceOS/HLD.md` | `01767b9aed9be9cc95ecd9f23b009efc083eade4` | Unchanged |
| `apps/siza/docs/modules/WorkforceOS/LLD.md` | `platforms/loki/docs/domains/business-suite/modules/WorkforceOS/LLD.md` | `8b6f5ddbdf6b6d824772cf69b7439104fb4ff25e` | Unchanged |
| `apps/siza/docs/modules/WorkforceOS/PRD.md` | `platforms/loki/docs/domains/business-suite/modules/WorkforceOS/PRD.md` | `18dda2f19090279802c9056e084a50dda636ad7b` | Unchanged |
| `apps/siza/docs/modules/WorkforceOS/QUICK_START.md` | `platforms/loki/docs/domains/business-suite/modules/WorkforceOS/QUICK_START.md` | `bc88bb3a0c489d9b5a4bb98bc2872a75a03a58ff` | Unchanged |
| `apps/siza/governance/.env.example` | `platforms/loki/server/domains/business-suite/infra/governance/.env.example` | `31b29ff8e5c9e799c933d2d587b2e971260220e3` | Unchanged |
| `apps/siza/governance/.gitignore` | `platforms/loki/server/domains/business-suite/infra/governance/.gitignore` | `d27c8d315b9f5dff6b00089463c7649f617081a5` | Unchanged |
| `apps/siza/governance/README.md` | `platforms/loki/docs/domains/business-suite/governance/README.md` | `5aef1c61a9e7161305b4d9b8c1cf3547b1eb5a28` | Unchanged |
| `apps/siza/governance/apps/compliance-api/package.json` | `platforms/loki/server/domains/business-suite/apps/compliance-api/package.json` | `9f3f60807b7edae3aa75ed037ef513dc5617bc72` | Unchanged |
| `apps/siza/governance/apps/compliance-api/src/index.ts` | `platforms/loki/server/domains/business-suite/apps/compliance-api/src/index.ts` | `be674a699450a5f542cd3260080cfaaa70c5362e` | Entry point adapted |
| `apps/siza/governance/apps/compliance-api/tsconfig.json` | `platforms/loki/server/domains/business-suite/apps/compliance-api/tsconfig.json` | `5a176c710395908e3016817d70b880ebabb39ee3` | Unchanged |
| `apps/siza/governance/apps/consent-api/package.json` | `platforms/loki/server/domains/business-suite/apps/consent-api/package.json` | `253cf76eb790f446b3495823b15c3d023fc65759` | Unchanged |
| `apps/siza/governance/apps/consent-api/src/index.ts` | `platforms/loki/server/domains/business-suite/apps/consent-api/src/index.ts` | `e86efd0399f135dfa205eae2a97df132f2ff7bf7` | Entry point adapted |
| `apps/siza/governance/apps/consent-api/tsconfig.json` | `platforms/loki/server/domains/business-suite/apps/consent-api/tsconfig.json` | `5a176c710395908e3016817d70b880ebabb39ee3` | Unchanged |
| `apps/siza/governance/apps/console/index.html` | `platforms/loki/ui/domains/business-suite/governance/index.html` | `72eadbef7fcf33d2be46c1e377fac6638f4e1c12` | Unchanged |
| `apps/siza/governance/apps/console/package.json` | `platforms/loki/ui/domains/business-suite/governance/package.json` | `2c691cac1660e825f74487c764e08990fc5a756e` | Unchanged |
| `apps/siza/governance/apps/console/src/main.tsx` | `platforms/loki/ui/domains/business-suite/governance/src/main.tsx` | `ebe798cecf7003ad46e767b2a65afe265d93b1c8` | Entry point adapted |
| `apps/siza/governance/apps/console/src/style.css` | `platforms/loki/ui/domains/business-suite/governance/src/style.css` | `d2148ae17a5db0a0fc92c82d8c65b0488bdfd801` | Adapted |
| `apps/siza/governance/apps/console/tsconfig.json` | `platforms/loki/ui/domains/business-suite/governance/tsconfig.json` | `1ff7427ee56e534f488a1fa8c0ef308edcb564d0` | Unchanged |
| `apps/siza/governance/docker-compose.yml` | `platforms/loki/server/domains/business-suite/infra/governance/docker-compose.yml` | `0f4d9ccd45c2bf09d2fb7c924b650c5ed4d7dc8b` | Unchanged |
| `apps/siza/governance/docs/ARCHITECTURE_DECISIONS.md` | `platforms/loki/docs/domains/business-suite/governance/ARCHITECTURE_DECISIONS.md` | `4161560ed37a1e6f3912470f337746bbdf076ef9` | Unchanged |
| `apps/siza/governance/docs/GAPS_IMPROVEMENTS.md` | `platforms/loki/docs/domains/business-suite/governance/GAPS_IMPROVEMENTS.md` | `cc29943466dce567f2072022649028ad6527e8a1` | Unchanged |
| `apps/siza/governance/docs/GETTING_STARTED.md` | `platforms/loki/docs/domains/business-suite/governance/GETTING_STARTED.md` | `4a3d1f37de09fff072ddb2eec3318ddbdcc87fb7` | Unchanged |
| `apps/siza/governance/docs/HLD.md` | `platforms/loki/docs/domains/business-suite/governance/HLD.md` | `b624ebbcf7a26a8f0e2c695dd9ac54c585ef79f3` | Unchanged |
| `apps/siza/governance/docs/LLD.md` | `platforms/loki/docs/domains/business-suite/governance/LLD.md` | `3266ef20b88710b244bd4661d03ab0b2ac895fab` | Unchanged |
| `apps/siza/governance/docs/PRD.md` | `platforms/loki/docs/domains/business-suite/governance/PRD.md` | `5d199c029eefdc5dbdf2d1a2e863dc49ce7b9d18` | Unchanged |
| `apps/siza/governance/docs/SDK_SPECIFICATION.md` | `platforms/loki/docs/domains/business-suite/governance/SDK_SPECIFICATION.md` | `f66dd9e826403ca73bf5de8efe0a5432093784c2` | Unchanged |
| `apps/siza/governance/docs/SECURITY.md` | `platforms/loki/docs/domains/business-suite/governance/SECURITY.md` | `14dad994055a6bd729d0b539c989cb823d8d38f7` | Unchanged |
| `apps/siza/governance/package.json` | `platforms/loki/server/domains/business-suite/infra/governance/standalone-package.json` | `93ecf82476255a644a57bbfc48ae83559a760138` | Unchanged |
| `apps/siza/governance/packages/compliance-sdk/package.json` | `platforms/loki/server/domains/business-suite/packages/compliance-sdk/package.json` | `49f87142f9ed3d4a22bf52ecbb00c5997bddc2c9` | Unchanged |
| `apps/siza/governance/packages/compliance-sdk/src/index.ts` | `platforms/loki/server/domains/business-suite/packages/compliance-sdk/src/index.ts` | `57d28594e4e2a158b00e36d3e454c3c9ef9ee4a3` | Unchanged |
| `apps/siza/governance/packages/consent-sdk/package.json` | `platforms/loki/server/domains/business-suite/packages/consent-sdk/package.json` | `89eb515f1f71a7cd3026c60a099b42d632c9afc3` | Unchanged |
| `apps/siza/governance/packages/consent-sdk/src/index.ts` | `platforms/loki/server/domains/business-suite/packages/consent-sdk/src/index.ts` | `8fc8a231f629f1ff1e30c977e2d922033fdaf16c` | Unchanged |
| `apps/siza/governance/packages/contracts/package.json` | `platforms/loki/server/domains/business-suite/packages/contracts/package.json` | `9255939e22505c4606ded8bd6cab835d92da600a` | Unchanged |
| `apps/siza/governance/packages/contracts/src/index.ts` | `platforms/loki/server/domains/business-suite/packages/contracts/src/index.ts` | `2d73375df2e3a043f0f36b06e2c02413dedef347` | Unchanged |
| `apps/siza/governance/packages/database/drizzle.config.ts` | `platforms/loki/server/domains/business-suite/packages/database/drizzle.config.ts` | `906e4a888c75c76558cb41dd14644ae6673f9dcf` | Unchanged |
| `apps/siza/governance/packages/database/package.json` | `platforms/loki/server/domains/business-suite/packages/database/package.json` | `d63da6fa19c881e9b617ea851ab40238cc81556b` | Unchanged |
| `apps/siza/governance/packages/database/src/index.ts` | `platforms/loki/server/domains/business-suite/packages/database/src/index.ts` | `acae5d9044991169b5bafb369ecbe4ccb8f074a0` | Unchanged |
| `apps/siza/governance/packages/database/src/schema.ts` | `platforms/loki/server/domains/business-suite/packages/database/src/schema.ts` | `fd5b2c64db006b2566765bb2bf416c3a86f81d09` | Unchanged |
| `apps/siza/governance/pnpm-workspace.yaml` | `platforms/loki/server/domains/business-suite/pnpm-workspace.yaml` | `3ff5faaaf5f139c707e338e7e89e51606e9e0ace` | Unchanged |
| `apps/siza/governance/turbo.json` | `platforms/loki/server/domains/business-suite/turbo.json` | `b1e1fc1e6b55bf1f9433906812ba4f4a8958e7b4` | Unchanged |
| `apps/siza/infra/docker-compose.yml` | `platforms/loki/server/domains/business-suite/infra/docker-compose.yml` | `14b8c2e8964a696880b7d1974377af3829eba041` | Unchanged |
| `apps/siza/package.json` | `platforms/loki/server/domains/business-suite/package.json` | `b5d89915928b89dd67f04b0cbc41dc835cf2efd4` | Adapted |
| `apps/siza/packages/shared/package.json` | `platforms/loki/server/domains/business-suite/packages/shared/package.json` | `bb1ff961344defa9d30743b51a674ef68896d758` | Unchanged |
| `apps/siza/packages/shared/src/business-catalog.ts` | `platforms/loki/server/domains/business-suite/packages/shared/src/business-catalog.ts` | `0f90a70e4997ac498790843e32754a82e38fd90d` | Unchanged |
| `apps/siza/packages/shared/src/catalog.ts` | `platforms/loki/server/domains/business-suite/packages/shared/src/catalog.ts` | `875c75d2f770a6957188846bb3d413b6f21bf0e0` | Unchanged |
| `apps/siza/pnpm-workspace.yaml` | `platforms/loki/server/domains/business-suite/pnpm-workspace.yaml` | `3ff5faaaf5f139c707e338e7e89e51606e9e0ace` | Unchanged |

## Governance workspace consolidation

The previous standalone governance root manifest is retained as `server/domains/business-suite/infra/governance/standalone-package.json` for provenance, not as a workspace package. Its scripts/dependencies are merged into the Business Suite root. Both original pnpm-workspace.yaml blobs were identical and share one destination. The governance runtime processes and database remain isolated and disabled by default. No separate Loki Governance sidebar or top-level API prefix remains. Existing GovernanceOS business capabilities are retained alongside ConsentOS and ComplianceOS; overlapping domain names are not treated as identical implementations.

Verification for the follow-up governance refactor: 29 gateway registry tests passed on Node 22.16.0 against exact Git-blob-matched copies of the registry and test file; all 179 original Siza inventory entries resolve and all 132 original Markdown hashes match. Full dependency installation, UI build, browser and database integration were not executed.
