# Single React UI source consolidation

Base: `26130f618e42a3202611167bc61b9f0935862739` (main). This is a source-layout refactor, not a feature rewrite. The pre-existing unified React root and Vite build remain authoritative. All 166 tracked blobs under `ui/domains` have a unique destination: 115 feature-source/assets, 51 historical standalone files. One relocated source file (Business Suite App) changes its Governance import; all other moved blobs retain their original content exactly. The [machine-readable inventory](ui-source-moves.json) records original paths and hashes.

## Active layout

```text
ui/
  index.html
  package.json
  vite.config.ts
  tailwind.config.js
  src/
    main.tsx
    common/
    config/
    dcs/
    editor/
    content-studio/
    forma/
    lms/
    task-master/
    vaulta/
    web-builder/
    business-suite/
      governance/
````

All feature folders contain React components, providers, hooks, services, assets and styles, not independent app manifests or HTML entry points. Standalone configs, manifests, lockfiles, HTML, public starter assets and former root-mount files are retained under [ui-standalone-reference](ui-standalone-reference/) with a .txt suffix (not executed or installed). The unified application's existing package, Vite dev proxy, backend contracts, styles and auth flows remain unchanged. Tailwind scans the relocated LMS and Web Builder files with the existing LMS theme. Navigation intentionally retains existing document reloads between domain groups and feature-local router basenames to avoid global CSS/provider regressions; no new SPA routing behavior is introduced. Existing governance restrictions remain unchanged.

## Route compatibility

| Feature | Existing route |
| --- | --- |
| Config / DCS / editor | /config, /dcs, /cms |
| Content Studio | /content-studio |
| Forms | /forma, /form/:id, /f/:id, /forma/f/:id |
| LMS | /lms/* |
| Task Master | /task-master/* |
| Vaulta | /vaulta/* |
| Web Builder | /web-builder |
| Business Suite / support portal | /business-suite/*, /business-suite/support-portal |
| Governance | /business-suite/governance/* |
| Workspace controls | /workspace/members, /workspace/integrations, /workspace/recovery |

## Verification

`npm run verify:inventory` retains the earlier 519-file preservation check with the new path mapping. `npm run verify:ui-layout` checks the complete move inventory, single active UI manifest and root, and active references. Use `node scripts/verify-ui-layout.mjs --exact` on the refactor commit to compare moved file blob hashes against the baseline (except the documented Governance import adjustment). For acceptance install dependencies, build shared packages, run UI typecheck/build, and exercise all existing routes and domain workflows against a disposable deployment. Full functional parity is not certified by file preservation alone. No server or CI trigger changes in this PR.

## Recorded static evidence

At commit `e8d3a1f9137f453805d40ee3a3dd13f43d55f734`, the GitHub recursive trees were complete (not truncated). All 166 move destinations exist; 165 exact blob hashes match; the only adapted moved blob is the Business Suite Governance import. No `ui/domains` entries or nested package/HTML manifests remain. Among pre-existing `ui/src` files only `main.tsx` was changed (import paths). The full original 519-file inventory from `4e069e3235ab2b99026dd39a450c1236437ac06c` resolves with zero missing files. The server subtree SHA is unchanged (`086267bd3119d6e09c7dad8e9cb752941fc366c6`). These are direct Git-tree comparisons, not a local execution of the verification scripts. The release script now includes the UI layout verifier, and browser smoke coverage includes all feature entry routes and both public form URL variants. Local `git ls-remote` failed DNS resolution for github.com; pnpm is unavailable. Full relative-import scan, TypeScript build, UI build and browser tests were not executed; keep the PR draft until runtime parity is verified. No production deployment or merge was performed.
