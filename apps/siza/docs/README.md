# Siza documentation

Central index for the original documentation, design notes, PRDs and API collections preserved during the domain consolidation. All 25 original documentation/collection files from the first consolidation and the subsequently added Web Builder plan are retained byte-for-byte. The six original HTML application entry points are source files, not documentation; five remain unchanged in the relocated domain UIs and the common UI entry was updated by the original refactor.

## Batch implementation

- [Batch 01 foundation implementation and setup](BATCH_01_FOUNDATION.md)
- [Batch 02 LMS implementation and acceptance tracker](BATCH_02_LMS.md)

## Product roadmap

- [Universal business workspace roadmap and engineering tracker](UNIVERSAL_BUSINESS_WORKSPACE_ROADMAP.md) — nine target domains, shared architecture, 12 batches and 72 planned work packages.

## Current setup

Use the [Siza README](../README.md#run) for the unified application startup. Original documents are kept verbatim for provenance: standalone commands, ports, relative paths, sample URLs and API collection base URLs may describe the pre-consolidation layout. The table below provides the current source and route locations; it does not certify a runtime build.

| Domain | UI source | Server source | UI route | Gateway API |
| --- | --- | --- | --- | --- |
| Config | [config](../ui/src/config/) | [platform](../server/src/) | `/config` | `/api/config` |
| DCS | [dcs](../ui/src/dcs/) | [platform](../server/src/) | `/dcs` | `/api/dcs` |
| CMS editor | [editor](../ui/src/editor/) | [platform](../server/src/) | `/cms` | `/api/cms` |
| Content Studio | [UI](../ui/src/content-studio/) | [CMS](../server/domains/cms/) | `/content-studio` | `/content-studio/api` |
| Forma | [UI](../ui/src/forma/) | [API](../server/domains/forma/) | `/forma`, `/f/:id` | `/typeform/api` |
| LMS | [UI](../ui/src/lms/) | [API](../server/domains/lms/) | `/lms` | `/lms/api` |
| Task Master | [UI](../ui/src/task-master/) | [API](../server/domains/task-master/) | `/task-master` | `/notes/api` |
| Vaulta | [UI](../ui/src/vaulta/) | [API](../server/domains/vaulta/) | `/vaulta` | `/api/dm` |
| Web Builder | [UI](../ui/src/web-builder/) | [API](../server/domains/web-builder/) | `/web-builder` | `/web-builder/api` |
| Business Suite | [UI](../ui/src/business-suite/) | [API](../server/domains/business-suite/) | `/business-suite` | `/business-suite/api` |
| Business Suite — Governance (local development only) | [UI](../ui/src/business-suite/governance/) | [APIs](../server/domains/business-suite/apps/) | `/business-suite/governance` | `/business-suite/governance/consent/v1`, `/business-suite/governance/compliance/v1` |

Default gateway: `http://127.0.0.1:5000`. Development UI: `http://localhost:3000`. Configure original Postman collection base variables to match the applicable gateway prefix; the collection files themselves are not modified. CMS SDK, Compose, database schema and environment configuration remain in [server/domains/cms](../server/domains/cms/). The CMS README's original `docs/` references now resolve through the CMS section below, and the original standalone instructions are historical.

## Documentation by domain

### Platform configuration

- [README.md](domains/config/README.md)

### Dynamic configuration / feature flags

- [README.md](domains/dcs/README.md)

### CMS editor

- [README.md](domains/cms-editor/README.md)
- [SETUP_INSTRUCTIONS.md](domains/cms-editor/SETUP_INSTRUCTIONS.md)

### CMS / Content Studio

- [README.md](domains/cms/README.md)
- [API.md](domains/cms/API.md)
- [GETTING_STARTED.md](domains/cms/GETTING_STARTED.md)
- [HLD.md](domains/cms/HLD.md)
- [LLD.md](domains/cms/LLD.md)
- [PRD.md](domains/cms/PRD.md)
- [IMPROVEMENTS.md](domains/cms/IMPROVEMENTS.md)

### Forma

- [README.md](domains/forma/README.md)
- [Typeform-Clone-API.postman_collection.json](domains/forma/Typeform-Clone-API.postman_collection.json)

### LMS

- [plan.txt](domains/lms/plan.txt)

### Task Master

- [notes-app.txt](domains/task-master/notes-app.txt)

### Vaulta

- [SERVER_README.md](domains/vaulta/SERVER_README.md)
- [UI_README.md](domains/vaulta/UI_README.md)
- [ex-doc.md](domains/vaulta/ex-doc.md)
- [prd.md](domains/vaulta/prd.md)
- [repo.txt](domains/vaulta/repo.txt)
- [Document_Master_API.postman_collection.json](domains/vaulta/Document_Master_API.postman_collection.json)

### Web Builder

- [Original plan](domains/web-builder/plan.md)
- [Integration and preservation inventory](domains/web-builder/README.md)

### Product requirements (original _prd)

- [attendance.md](prd/attendance.md)
- [auth.md](prd/auth.md)
- [school.md](prd/school.md)
- [teacher.md](prd/teacher.md)

## Original-to-current preservation inventory

Baseline: `0f4baeb815cc4ca980c63441e4cf2cf334fb75dc` (`platforms/loki/`). The SHA column identifies the original Git blob; destination content must match it exactly.

| Original path | Current path (relative to Siza) | Original Git blob |
| --- | --- | --- |
| `ui/src/editor/README.md` | [`docs/domains/cms-editor/README.md`](domains/cms-editor/README.md) | `185c89320b886ded6d9ea0b601bbe0ede7908f32` |
| `SETUP_INSTRUCTIONS.md` | [`docs/domains/cms-editor/SETUP_INSTRUCTIONS.md`](domains/cms-editor/SETUP_INSTRUCTIONS.md) | `2e43ef6b1854db753f1080b0ea5b0ec6c6fd58b8` |
| `cms/docs/API.md` | [`docs/domains/cms/API.md`](domains/cms/API.md) | `f87cc91dc2ca2a1643ab98b085d9b05bfa5607a7` |
| `cms/docs/GETTING_STARTED.md` | [`docs/domains/cms/GETTING_STARTED.md`](domains/cms/GETTING_STARTED.md) | `49a28bf6ad0c789cd308cfa97de0b83d81a8cb87` |
| `cms/docs/HLD.md` | [`docs/domains/cms/HLD.md`](domains/cms/HLD.md) | `df9ec1ded6e3701cb8ad0948b8a75e7849dff7f1` |
| `cms/docs/IMPROVEMENTS.md` | [`docs/domains/cms/IMPROVEMENTS.md`](domains/cms/IMPROVEMENTS.md) | `d6001ae69b5557f1031624dfee91f47702769a88` |
| `cms/docs/LLD.md` | [`docs/domains/cms/LLD.md`](domains/cms/LLD.md) | `0a3e041b9518e3ea844846254a9fc6a14b64c3c8` |
| `cms/docs/PRD.md` | [`docs/domains/cms/PRD.md`](domains/cms/PRD.md) | `88d47222ba7ad1f55a7a7396be287a17d8be6294` |
| `cms/README.md` | [`docs/domains/cms/README.md`](domains/cms/README.md) | `c4f5f8756fb610bb04296541d14cabd7fc94543b` |
| `ui/src/config/README.md` | [`docs/domains/config/README.md`](domains/config/README.md) | `f892a95c5a3712ccdf55b312509fa967846e58d3` |
| `ui/src/dcs/README.md` | [`docs/domains/dcs/README.md`](domains/dcs/README.md) | `36ce0fd51f2168832fb22de944ad97da987a8b31` |
| `forma/README.md` | [`docs/domains/forma/README.md`](domains/forma/README.md) | `204cc65870f09e8e22181000eb602a9aee205ebc` |
| `forma/Typeform-Clone-API.postman_collection.json` | [`docs/domains/forma/Typeform-Clone-API.postman_collection.json`](domains/forma/Typeform-Clone-API.postman_collection.json) | `ceb2b64380e33b59911f5804a2f71d259c269641` |
| `lms/plan.txt` | [`docs/domains/lms/plan.txt`](domains/lms/plan.txt) | `4a65e61d78473973bb043b0a4568f14ad4cf440a` |
| `task-master/notes-app.txt` | [`docs/domains/task-master/notes-app.txt`](domains/task-master/notes-app.txt) | `56d12ec47b2782adc5a2618b10b4149949e1b334` |
| `vaulta/server/postman/Document_Master_API.postman_collection.json` | [`docs/domains/vaulta/Document_Master_API.postman_collection.json`](domains/vaulta/Document_Master_API.postman_collection.json) | `e766b5a03e38ecb9dc59e3dfb29ba61882380387` |
| `vaulta/server/ex-doc.md` | [`docs/domains/vaulta/ex-doc.md`](domains/vaulta/ex-doc.md) | `8b9c76587ed9ac8bd4c172ce76f5600a062a1813` |
| `vaulta/server/prd.md` | [`docs/domains/vaulta/prd.md`](domains/vaulta/prd.md) | `d720b773fd2ec877097b44f0c597516310c070a3` |
| `vaulta/repo.txt` | [`docs/domains/vaulta/repo.txt`](domains/vaulta/repo.txt) | `f6a655af4c92fd93bcf6679ff3eef3510537b657` |
| `vaulta/server/README.md` | [`docs/domains/vaulta/SERVER_README.md`](domains/vaulta/SERVER_README.md) | `4d45a2843e422b9d2c089d771a1402ca195c9cb9` |
| `vaulta/ui/README.md` | [`docs/domains/vaulta/UI_README.md`](domains/vaulta/UI_README.md) | `4cbae7bc1e0b52227863d3d78157454524299216` |
| `_prd/attendance.md` | [`docs/prd/attendance.md`](prd/attendance.md) | `6160ba304a65f5ac0fa8bce160a3d9417c947525` |
| `_prd/auth.md` | [`docs/prd/auth.md`](prd/auth.md) | `98f34f7acfa8afecde05be31b213489144e42c77` |
| `_prd/school.md` | [`docs/prd/school.md`](prd/school.md) | `107f8b4d19277a3810ae157a1d363e87f2b4801b` |
| `_prd/teacher.md` | [`docs/prd/teacher.md`](prd/teacher.md) | `bc38a39b4c387ed21586c125166147e6138c02a7` |

The root [SETUP_INSTRUCTIONS.md](../SETUP_INSTRUCTIONS.md) is now a navigation stub; its complete original text is stored in the CMS editor documentation. No domain implementation, configuration, HTML entry point, storage asset, or API behavior was altered by this documentation-only commit.

## Historical consolidation and current setup

- [Business Suite original README](domains/business-suite/README.md) and [capability documentation](domains/business-suite/modules/)
- [Governance original README](domains/business-suite/governance/README.md) and [original security notes](domains/business-suite/governance/SECURITY.md)
- [Current setup and full file inventory](domains/SIZA_CONSOLIDATION.md)

The historical inventory records the pre-relocation paths; current destinations are under `apps/siza` with the same relative paths. All 132 original Siza Markdown documents are preserved byte-for-byte. Their standalone instructions are historical; use the current consolidation guide for Siza runtime paths.

### Support and CMS

- [Batch 03 — Support](BATCH_03_SUPPORT.md)
- [Batch 04 — CMS](BATCH_04_CMS.md)

- [Batches 05–10 — Business domain implementation and acceptance](BATCHES_05_10_BUSINESS_DOMAINS.md)

- [Batch 11 — Cross-domain integration](BATCH_11_INTEGRATIONS.md)
- [Batch 12 — Production readiness and release evidence](BATCH_12_RELEASE_READINESS.md)

## Single React UI source layout

See [UI source consolidation](UI_SOURCE_CONSOLIDATION.md) and its exact [move inventory](ui-source-moves.json). Historical standalone paths in preserved documents are either mapped to active source or explicitly retired and recoverable from Git history.
