# SaaS / PaaS Cross-Cutting Capabilities

One TypeScript package, `@saplings/capabilities`, with 18 capability modules (A–R), derived from the 18 user-provided architecture PDF briefs. Each module has working starter code in `src/<domain>/` and HLD, LLD, onboarding, and gaps/improvements documents in `docs/<domain>/`. Original A–R PDFs are available directly in `docs/`; the pre-existing identical copies in `references/` remain for compatibility.

## Start

From the Saplings repository root:

```bash
pnpm install --frozen-lockfile
pnpm run build:capabilities
pnpm run typecheck:capabilities
```

For standalone development, run `npm install`, `npm run build`, and `npm run typecheck` from the `capabilities/` directory.

## Package layout and imports

All 18 modules share one manifest, one TypeScript configuration and one output directory. The single `src/` tree holds only code, and the single `docs/` tree holds the existing architecture briefs and domain documentation.

```text
capabilities/
  package.json
  tsconfig.json
  src/
    index.ts
    accessibility/index.ts
    ... (18 capability modules)
  docs/
    CAPABILITY-MAP.md
    accessibility/README.md
    accessibility/HLD.md
    ... (18 domain documentation folders and existing architecture briefs)
  dist/
    index.js
    index.d.ts
    accessibility/index.js
    ...
```

```ts
import { createContext } from '@saplings/capabilities';
import { resolveLocale } from '@saplings/capabilities/globalization';
import { WorkflowRunner } from '@saplings/capabilities/workflows';
```

The former private `@platform/<module>` package names are replaced by `@saplings/capabilities/<module>`. The root entry point also re-exports the existing named APIs. This remains a private package; it can be packed or linked for internal consumers, but is not published to a registry. From a consumer, install the built local package using `npm install /path/to/saplings/capabilities`.

## Scope and important limitations
- Packages are **implemented starter slices**; the briefs describe target architectures with broader scope.
- Memory implementations do **not** supply durability, multi-node safety, evidence integrity, billing correctness or legally compliant processing.
- Provider interfaces are intentionally unbound until infrastructure, credentials, ownership and security review are selected.
- No automated tests/test scripts/frameworks were created, per request. The Q package is a quality-policy registry, not a test harness.

See [capability map](CAPABILITY-MAP.md) and [architecture](architecture.md).

## A–R architecture PDF briefs

- [A_Internationalization_Localization_Regional_Behavior.pdf](A_Internationalization_Localization_Regional_Behavior.pdf)
- [B_Accessibility_Inclusive_Design.pdf](B_Accessibility_Inclusive_Design.pdf)
- [C_Context_Propagation_Request_Lifecycle.pdf](C_Context_Propagation_Request_Lifecycle.pdf)
- [D_API_Contract_Governance.pdf](D_API_Contract_Governance.pdf)
- [E_Security_Privacy_Engineering.pdf](E_Security_Privacy_Engineering.pdf)
- [F_Entitlements_Plans_Commercial_Controls.pdf](F_Entitlements_Plans_Commercial_Controls.pdf)
- [G_Workflow_State_Machine_Infrastructure.pdf](G_Workflow_State_Machine_Infrastructure.pdf)
- [H_Search_Discovery_Indexing.pdf](H_Search_Discovery_Indexing.pdf)
- [I_Data_Lifecycle_Schema_Evolution.pdf](I_Data_Lifecycle_Schema_Evolution.pdf)
- [J_Concurrency_Coordination.pdf](J_Concurrency_Coordination.pdf)
- [K_Background_Processing_Resource_Lifecycle.pdf](K_Background_Processing_Resource_Lifecycle.pdf)
- [L_Notifications_Communications_Templates.pdf](L_Notifications_Communications_Templates.pdf)
- [M_Auditability_Compliance_Evidence.pdf](M_Auditability_Compliance_Evidence.pdf)
- [N_Platform_Operations_Control_Plane.pdf](N_Platform_Operations_Control_Plane.pdf)
- [O_Cost_Management_Resource_Accounting.pdf](O_Cost_Management_Resource_Accounting.pdf)
- [P_Developer_Experience_Platform_Governance.pdf](P_Developer_Experience_Platform_Governance.pdf)
- [Q_Testing_Quality_Engineering.pdf](Q_Testing_Quality_Engineering.pdf)
- [R_AI_Model_Governance.pdf](R_AI_Model_Governance.pdf)
