# Upstream sources

Exact source blobs and license notices are listed below. DOMPurify declaration import is redirected to the colocated Trusted Types declarations. DOMPurify is used under its Apache-2.0 option; bcrypt and CORS retain their original licenses. CORS requires object-assign and vary at runtime. No security algorithm is rewritten.

- dcodeIO/bcrypt.js@v3.0.3:index.js (4a19b3d12f433624ba5159f857d6a1ea0cb945f1) → bcrypt/index.js
- dcodeIO/bcrypt.js@v3.0.3:index.d.ts (3ae838f0b98f58b8c68beeb4684def85dd6e20f3) → bcrypt/index.d.ts
- dcodeIO/bcrypt.js@v3.0.3:types.d.ts (3cbe5b16fe7c29598b1aee674ab893b1bdca6a63) → bcrypt/types.d.ts
- dcodeIO/bcrypt.js@v3.0.3:LICENSE (6ffc6d982945fa5ea6d5685ce14f85c88308b42a) → package-root LICENSE (consolidated bcrypt notice)
- cure53/DOMPurify@3.5.1:dist/purify.es.mjs (5055224c9325c1542dcb620933dbf5a12f4f6122) → dompurify/index.mjs
- cure53/DOMPurify@3.5.1:dist/purify.es.d.mts (564716d3fbfccf3452a13239256fbe2b539cb979) → dompurify/index.d.mts (declaration adapted)
- cure53/DOMPurify@3.5.1:LICENSE (d645695673349e3947e8e5ae42332d0ac3164cd7) → package-root LICENSE (consolidated dompurify notice)
- expressjs/cors@v2.8.6:lib/index.js (ad899cae9539e4cfdf5839528e4a78441d5b847f) → cors/index.cjs
- expressjs/cors@v2.8.6:LICENSE (fd10c843f2bab584e53933b7d1fc445b9aef9bfc) → package-root LICENSE (consolidated cors notice)
- DefinitelyTyped/DefinitelyTyped@ef0057441aaad7cf1f964e825d33e1d6b4461689:types/cors/index.d.ts (5ab0dcf5f07af2f765150e974e83d1d5607f4e73) → cors/index.d.cts
- DefinitelyTyped/DefinitelyTyped@ef0057441aaad7cf1f964e825d33e1d6b4461689:LICENSE (c3ee6e73d5736bd3b45fa59722d0c61d12617a91) → package-root LICENSE (consolidated cors notice)
- DefinitelyTyped/DefinitelyTyped@ef0057441aaad7cf1f964e825d33e1d6b4461689:types/trusted-types/lib/index.d.ts (2c7ccd4b8063129830ff54851b0084de8826fab9) → dompurify/trusted-types.d.ts
- DefinitelyTyped/DefinitelyTyped@ef0057441aaad7cf1f964e825d33e1d6b4461689:LICENSE (c3ee6e73d5736bd3b45fa59722d0c61d12617a91) → package-root LICENSE (consolidated dompurify notice)

## Additional imports

- JSON Web Token 9.0.3: src/jwt/UPSTREAM.md, original runtime and DefinitelyTyped declarations, with local ms declaration reference. Dependencies pinned in the workspace lockfile. Integrity records for additional transitive dependencies were obtained from public lockfile blob 02d52276209e83aa358ad7d228a4dcf66f5011ec and independently cross-checked against QwenLM/qwen-code lockfile blob b6304ea1673516121b25f6573d1f239be2aa904e.
- Helmet 9.0.0 source revision 53ad221cd2c9e888b44ce5bc550c3b208fa02bed: src/helmet/UPSTREAM.md, all middleware and original license; compiled TypeScript.

## Layout and licensing

All modules reside directly under `src/`. All upstream license notices (including type declaration licenses) are consolidated verbatim in the package-root `LICENSE`; no nested license files are distributed. Per-module UPSTREAM records retain the original source paths and blob IDs for provenance. Nested package.json files that define CommonJS boundaries are retained.
