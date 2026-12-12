# Single React UI source consolidation

Base: `26130f618e42a3202611167bc61b9f0935862739` (main). This is a source-layout refactor, not a feature rewrite. The pre-existing unified React root and Vite build remain authoritative. All 166 tracked blobs under `ui/domains` are explicitly accounted for: 115 feature-source/assets are relocated, and 51 obsolete standalone files are intentionally retired at the maintainer's request. At the initial source relocation, one source file (Business Suite App) changed its Governance import and the other 114 relocated source blobs retained their original content exactly. The later shared-shell integration intentionally adapts additional UI files; those are explicitly marked in the move inventory. The [machine-readable inventory](ui-source-moves.json) records original paths and hashes.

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
```

All feature folders contain React components, providers, hooks, services, assets and styles, not independent app manifests or HTML entry points. Obsolete standalone configs, manifests, lockfiles, HTML, unused starter assets and former root-mount files are removed from the active tree; their exact original content remains recoverable from the base commit and Git history. No duplicate archive folder is retained. The unified application's existing package, Vite dev proxy, backend contracts, styles and auth flows remain unchanged. Tailwind scans the relocated LMS and Web Builder files with the existing LMS theme. Navigation intentionally retains existing document reloads between domain groups and feature-local router basenames to avoid global CSS/provider regressions; no new SPA routing behavior is introduced. Existing governance restrictions remain unchanged.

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

`npm run verify:inventory` accounts for all 519 baseline files using the explicit move and retirement lists; any unexpected missing path fails verification. `npm run verify:ui-layout` checks all original UI paths and hashes against the move/retirement inventory, requires the retired files to be absent from the active tree, and verifies the single active UI manifest, root and active references. Use `node scripts/verify-ui-layout.mjs --exact` on the refactor commit to compare moved file blob hashes against the baseline (except the documented Governance import adjustment). For acceptance install dependencies, build shared packages, run UI typecheck/build, and exercise all existing routes and domain workflows against a disposable deployment. Full functional parity is not certified by file preservation alone. No server or CI trigger changes in this PR.

## Recorded static evidence

At commit `e8d3a1f9137f453805d40ee3a3dd13f43d55f734`, the GitHub recursive trees were complete (not truncated). All 166 move destinations exist; 165 exact blob hashes match; the only adapted moved blob is the Business Suite Governance import. No `ui/domains` entries or nested package/HTML manifests remain. Among pre-existing `ui/src` files only `main.tsx` was changed (import paths). The full original 519-file inventory from `4e069e3235ab2b99026dd39a450c1236437ac06c` resolves with zero missing files. The server subtree SHA is unchanged (`086267bd3119d6e09c7dad8e9cb752941fc366c6`). These are direct Git-tree comparisons, not a local execution of the verification scripts. The release script now includes the UI layout verifier, and browser smoke coverage includes all feature entry routes and both public form URL variants. Local `git ls-remote` failed DNS resolution for github.com; pnpm is unavailable. Full relative-import scan, TypeScript build, UI build and browser tests were not executed; keep the PR draft until runtime parity is verified. No production deployment or merge was performed.

## Standalone reference cleanup

The maintainer requested removal of the redundant historical archive. All 51 obsolete standalone files and the archive README are removed from the branch. The move inventory now records active destinations separately from explicit retirements (original Git blob IDs). No active UI or backend file is changed by this cleanup. Historical verification results above describe the original refactor commit, not the post-cleanup tree. Full build and browser acceptance remain pending.

## Shared workspace shell

Follow-up: consolidate domain chrome into the common layout (one responsive Siza sidebar, one shared header and content region). FeatureNavigation and HeaderActions are React portals into shell-owned slots; they retain the feature's existing router and provider context. LMS, Task Master and authenticated Vaulta supply route links; Content Studio and Business Suite supply existing state-driven navigation actions (including all catalog-filtered capabilities and local Governance). Config/DCS creation buttons use the shared header. LMS breadcrumbs, Vaulta account/logout, content/editor actions, public Forms and feature tools remain. CMS and Business Suite use the shared workspace token control; Vaulta's independent authentication is unchanged. Web Builder palette/inspector are editor tools, not global navigation. Cross-domain document reloads remain intentionally to isolate existing global CSS and router basenames; intra-feature routing/state is unchanged. This is a shared-shell integration, not a full global-router or CSS namespace migration. The original 115 active files remain; deliberately adapted moved files are marked in the inventory. Full build, authenticated browser and responsive interaction verification required before merge.

The layout follow-up replaces the LMS and Task Master layout wrappers with navigation-only components and keeps Vaulta navigation inside its authenticated route boundary. Governance no longer renders a separate application shell. Shared FeatureContent handles page padding; route-level actions and breadcrumbs remain. Mobile menu closes on feature navigation and Escape. Business Suite updates the shared navigation selection as its capability route changes. Vaulta's existing search page is still a placeholder; the header search control opens that page without implying new search capability. Browser smoke now asserts one shell/header/sidebar across routes, actual Task Master and LMS navigation, mobile menu transitions, public form isolation, and authenticated CMS/Business Suite navigation. The tests are committed but not executed here.

Static verification at commit `cf11ae962d90cec5203cd2f367576249a3ab2e4d`: all 115 active move destinations exist; 102 untouched source blobs match their original Git hashes and all 13 adaptations are explicitly marked; zero unexplained missing or modified files; no old AppLayout/Layout component paths remain; server tree unchanged (`086267bd3119d6e09c7dad8e9cb752941fc366c6`). The common shell now also stays visible while lazy feature content loads and the global workspace switcher is collapsible above the active feature navigation. Full local checkout still fails GitHub DNS resolution; pnpm unavailable. Build/typecheck and browser tests remain unexecuted.
