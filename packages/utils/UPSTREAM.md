# Upstream sources

Runtime files and original license notices are copied from the following upstream tags. Blob IDs identify the exact retrieved content. Currency and slugify declaration module formats are adapted to their new package subpaths. No upstream runtime algorithms are modified.

- simov/slugify@v1.6.6:slugify.js (f5a6a1e7443b78656f1e1b7182a95a79676a288a) → slugify/index.cjs
- simov/slugify@v1.6.6:slugify.d.ts (e20f7957498f3e3ef3a0406bf65b30b49009e83f) → slugify/index.d.cts (declaration adapted)
- simov/slugify@v1.6.6:LICENSE (ebbb2c2b97a9bf9aa6c59f6f003b4968d4b511b8) → package-root LICENSE (consolidated slugify notice)
- scurker/currency.js@v2.0.4:src/currency.js (1edc89fe46fa8919fa05108c3543111558cac78c) → currency/index.js
- scurker/currency.js@v2.0.4:src/currency.d.ts (770fb923cb626bd94ed2b47ae6f5d7bc0c7e8488) → currency/index.d.ts (declaration adapted)
- scurker/currency.js@v2.0.4:license (6a5ef5d2edecfc226bb578b5869d1506611f0fd5) → package-root LICENSE (consolidated currency notice)
- MikeMcl/decimal.js@v10.6.0:decimal.mjs (18dc6409e055c067a20eb4c92930cbf482356801) → decimal/index.mjs
- MikeMcl/decimal.js@v10.6.0:decimal.d.ts (526a896de97bc27c1e7a2c5e7329022dd1a518e5) → decimal/index.d.mts
- MikeMcl/decimal.js@v10.6.0:LICENCE.md (e62dbae885d5afe4558b8d18d801c230c5098140) → package-root LICENSE (consolidated decimal notice)
- sindresorhus/camelcase@v8.0.0:index.js (e40f15750e9f8cdb5c08698032e37d7bebe2652b) → camelcase/index.js
- sindresorhus/camelcase@v8.0.0:index.d.ts (5dd440c8d6dff9c8699ea06259e90bb9cf62d9af) → camelcase/index.d.ts
- sindresorhus/camelcase@v8.0.0:license (fa7ceba3eb4a9657a9db7f3ffca4e4e97a9019de) → package-root LICENSE (consolidated camelcase notice)
- ai/nanoid@6.0.2:index.js (7b1ace7211885782a64272e57c7d7f0aae71299f) → nanoid/index.js
- ai/nanoid@6.0.2:index.browser.js (4b0fd19d18ae26594e4062b2d248fe8a53f2bcfa) → nanoid/index.browser.js
- ai/nanoid@6.0.2:index.d.ts (b239748968167fa5f00ac3f03fbf9b73f25a5e17) → nanoid/index.d.ts
- ai/nanoid@6.0.2:url-alphabet/index.js (8b3a92ae27169947f75d5906fec738ea74529168) → nanoid/url-alphabet/index.js
- ai/nanoid@6.0.2:non-secure/index.js (06f5478629c169f69d853796837c65d12ade44aa) → nanoid/non-secure/index.js
- ai/nanoid@6.0.2:non-secure/index.d.ts (5cd785df959b6257180befb7a84976454280a497) → nanoid/non-secure/index.d.ts
- ai/nanoid@6.0.2:LICENSE (b2e78ae87460b8ffaa39286084e2dddc9261ca21) → package-root LICENSE (consolidated nanoid notice)

## Additional imports

- Lodash 4.18.1: src/lodash/UPSTREAM.md, original runtime and declarations.

- Marked v18.4.1: src/marked/UPSTREAM.md, complete TypeScript source; compiled using TypeScript, CLI excluded.
- RRule v2.7.1: src/rrule/UPSTREAM.md, all TypeScript source and BSD license; compiled CommonJS.
- QRCode 1.5.4: src/qrcode/UPSTREAM.md, server/browser library runtime and Shift-JIS helper; runtime dependencies pinned to upstream package-lock versions dijkstrajs 1.0.2 and pngjs 5.0.0. CLI excluded.
- Day.js v1.11.23: src/dayjs/UPSTREAM.md, all 37 plugins, 143 locale sources, core and declarations; build adapts only module resolution and locale declaration paths.

## Layout and licensing

All modules reside directly under `src/`. All upstream license notices (including type declaration licenses) are consolidated verbatim in the package-root `LICENSE`; no nested license files are distributed. Per-module UPSTREAM records retain the original source paths and blob IDs for provenance. Nested package.json files that define CommonJS boundaries are retained.

- Chance: [upstream provenance](src/chance/UPSTREAM.md).
- HTTP errors: [upstream provenance](src/http-errors/UPSTREAM.md).
