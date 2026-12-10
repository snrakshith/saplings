# UI kit consolidation

The former toolkit root is now `packages/uikit`; the 11 existing modules remain under this directory and retain their package identities for existing consumers. New applications can adopt one dependency, `@saplings/uikit`, and import public subpaths. No former toolkit workspace remains.

## Decision register

| Capability | Decision |
| --- | --- |
| ES utilities, date, FP, iterators, storage, permissions, localization, framework-neutral hooks, utility types | Re-export the existing UI kit utility modules; exported symbol coverage was compared. Existing hardened implementation wins. |
| Node helpers | Reuse existing utils/server, exposed behind the Node condition. |
| React hooks | Reuse shared hooks where signatures match; tuple toggle and callable debounce adapters preserve the earlier return shapes. Standard hooks are also available under /hooks/standard. |
| Local/session storage, window size, event listener, clipboard, latest, click outside, layout effect | Retain previous implementations where return shapes or event/initialization semantics differ. |
| State | Keep partial-merge store and React selector; expose replacement-state and persistence/channel/document features through /state/standard. |
| Validation | Preserve original v schema and issues result at /validation; expose existing Zod compatibility at /validations and native parser at /validations/native. |
| Query caching | Move original query client, mutation and query hooks without replacement. |
| Other existing modules | Preserve client, forms, react, i18n, remote-config, storage and support under existing paths and expose facade entries. |

Original replaced source files and manifests are retained as text under [original](./consolidation/original/) for review; they are not compiled or published. All source that is not demonstrably redundant is retained. Package version is unchanged; no publication is performed. Runtime parity, install, build and browser tests still require execution.
