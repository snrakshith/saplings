# Web Builder — Loki integration

The existing Web Builder is grouped under Website creation in the Loki sidebar. This change relocates and integrates the existing implementation only; it does not implement roadmap items from [plan.md](plan.md).

## Source and runtime

- [Frontend](../../../ui/domains/web-builder/): existing drag-and-drop editor, component palette, responsive preview, property controls, component renderer and local draft save/load.
- [Backend](../../../server/domains/web-builder/): original authentication, project CRUD, ownership checks and page data API. Both original entry files, package manifests, lockfiles and the older editor are retained. The backend registry starts the original package's active `src/server.js`; the historical root `server.js` is not started.
- [Original plan](plan.md): preserved unchanged.

Open `/web-builder` through Loki's UI. The editor's original `website-builder-v2` localStorage key and serialization are unchanged; browser storage is origin-specific, so drafts on a different former development origin do not automatically migrate. The existing editor does not call the project/auth API; adding that integration is out of scope.

The unified UI uses Loki's current React 18, React DnD, UUID and Tailwind 3 build. The Web Builder CSS uses Tailwind directives compatible with that pipeline; its original Tailwind 4 manifest/configuration is retained as provenance, not a second active build. The shared manifest includes the original Craft.js dependencies for the retained older editor. Visual/build parity and dependency installation require verification.

## Configuration

Follow the [Loki setup](../../../README.md#run). Configure `server/domains/web-builder/.env` or set the following in the environment before starting Loki:

- `LOKI_WEB_BUILDER_MONGO_URI`: MongoDB URI; the domain's original default is `mongodb://localhost:27017/webbuilder`. The domain-local .env variable is `MONGO_URI`.
- `LOKI_WEB_BUILDER_JWT_SECRET`: dedicated JWT signing secret of at least 32 characters (domain-local `JWT_SECRET`). Required when started through Loki so the existing standalone fallback secret is not exposed through the shared gateway.
- `LOKI_WEB_BUILDER_CLIENT_URL`: optional CORS origin (domain-local `CLIENT_URL`).

The backend runs on loopback port 5107 behind Loki's public gateway (default port 5000). The existing domain installer automatically installs its backend dependencies using the relocated lockfile. No extra frontend process is needed.

| Existing API | Loki gateway |
| --- | --- |
| GET /api/health | GET /web-builder/api/health |
| POST /api/auth/register | POST /web-builder/api/auth/register |
| POST /api/auth/login | POST /web-builder/api/auth/login |
| GET /api/auth/me | GET /web-builder/api/auth/me |
| GET, POST /api/projects | GET, POST /web-builder/api/projects |
| GET, PUT, DELETE /api/projects/:id | GET, PUT, DELETE /web-builder/api/projects/:id |
| PUT /api/projects/:id/pages/:pageId | PUT /web-builder/api/projects/:id/pages/:pageId |

No controllers, models, middleware or editor logic were rewritten. The active server entry is adjusted for a numeric port, loopback binding and the integrated JWT configuration guard.

## Source preservation inventory

Baseline: `112561b17dbb81d0ebfcaaf6999f8dfa3992a524` (`platforms/loki/`). All 36 original tracked files have a destination. The active backend entry is the only intentionally edited relocated file; the other 35 are exact Git blob moves.

| Original path | New path (relative to Loki) | Original blob SHA | Treatment |
| --- | --- | --- | --- |
| `web-builder/backend/package-lock.json` | [`server/domains/web-builder/package-lock.json`](../../../server/domains/web-builder/package-lock.json) | `4f20f33f7c36b8a59861d5a4d9c145b246e5a4e6` | Exact move |
| `web-builder/backend/package.json` | [`server/domains/web-builder/package.json`](../../../server/domains/web-builder/package.json) | `c782537c74772ff6a2e1356e20b4b1d4047e330b` | Exact move |
| `web-builder/backend/server.js` | [`server/domains/web-builder/server.js`](../../../server/domains/web-builder/server.js) | `812bd5cf7f61d882d3b27b13524249b1ce9ea7cd` | Exact move |
| `web-builder/backend/src/app.js` | [`server/domains/web-builder/src/app.js`](../../../server/domains/web-builder/src/app.js) | `3d37fc5a1f3c6fb85046c27462169e6ebca443eb` | Exact move |
| `web-builder/backend/src/config/db.js` | [`server/domains/web-builder/src/config/db.js`](../../../server/domains/web-builder/src/config/db.js) | `24544a1aa7e1ff76fd554b76fbf5b1b371105f3d` | Exact move |
| `web-builder/backend/src/controllers/authController.js` | [`server/domains/web-builder/src/controllers/authController.js`](../../../server/domains/web-builder/src/controllers/authController.js) | `7ffa4a222107ba9b7c720e358bd0efa4e066c133` | Exact move |
| `web-builder/backend/src/controllers/projectController.js` | [`server/domains/web-builder/src/controllers/projectController.js`](../../../server/domains/web-builder/src/controllers/projectController.js) | `dde504079a9fe62cbcb0dd2b5082b60ee137b32f` | Exact move |
| `web-builder/backend/src/middleware/authMiddleware.js` | [`server/domains/web-builder/src/middleware/authMiddleware.js`](../../../server/domains/web-builder/src/middleware/authMiddleware.js) | `c0d94c358b7dbe51f88d1139747406a12ab8c829` | Exact move |
| `web-builder/backend/src/middleware/errorMiddleware.js` | [`server/domains/web-builder/src/middleware/errorMiddleware.js`](../../../server/domains/web-builder/src/middleware/errorMiddleware.js) | `1fb2f4e9232171d39d8fad59db9488673f8129ba` | Exact move |
| `web-builder/backend/src/models/Project.js` | [`server/domains/web-builder/src/models/Project.js`](../../../server/domains/web-builder/src/models/Project.js) | `24a31ebdb5c180ed9281345c9955199a5876b1f5` | Exact move |
| `web-builder/backend/src/models/User.js` | [`server/domains/web-builder/src/models/User.js`](../../../server/domains/web-builder/src/models/User.js) | `933e8bba988e39d534c7edb8ba14b226141e2574` | Exact move |
| `web-builder/backend/src/routes/authRoutes.js` | [`server/domains/web-builder/src/routes/authRoutes.js`](../../../server/domains/web-builder/src/routes/authRoutes.js) | `d992cbd51055ffe6c2ce79d3cbb3c30d7f1a50df` | Exact move |
| `web-builder/backend/src/routes/projectRoutes.js` | [`server/domains/web-builder/src/routes/projectRoutes.js`](../../../server/domains/web-builder/src/routes/projectRoutes.js) | `3370c9c4fb5c9384b49f8f9b2e3ae1fd9c2e1fba` | Exact move |
| `web-builder/backend/src/server.js` | [`server/domains/web-builder/src/server.js`](../../../server/domains/web-builder/src/server.js) | `01e555fd4ad0c6f4c4b4acdeb70308c89c76c8a8` | Integration wiring |
| `web-builder/backend/src/utils/asyncHandler.js` | [`server/domains/web-builder/src/utils/asyncHandler.js`](../../../server/domains/web-builder/src/utils/asyncHandler.js) | `120315789d46c3a2c2f0b93220b6804df1708a32` | Exact move |
| `web-builder/backend/src/utils/generateToken.js` | [`server/domains/web-builder/src/utils/generateToken.js`](../../../server/domains/web-builder/src/utils/generateToken.js) | `18c872b8cd6a4418bc08dc5afd0dabfad8146570` | Exact move |
| `web-builder/frontend/index.html` | [`ui/domains/web-builder/index.html`](../../../ui/domains/web-builder/index.html) | `a0d525a69a93d11fbdccb956c2faaf27d3170bb3` | Exact move |
| `web-builder/frontend/package-lock.json` | [`ui/domains/web-builder/package-lock.json`](../../../ui/domains/web-builder/package-lock.json) | `d8eeeb9fcdcd7a2b182ab8bffef15b1dcd8f1e5a` | Exact move |
| `web-builder/frontend/package.json` | [`ui/domains/web-builder/package.json`](../../../ui/domains/web-builder/package.json) | `b2d9b00d8f142ccf7e36b4f4a1390aa708173f63` | Exact move |
| `web-builder/frontend/postcss.config.js` | [`ui/domains/web-builder/postcss.config.js`](../../../ui/domains/web-builder/postcss.config.js) | `51a6e4e62be6d68903fc0f44a0bd8b4ea4eae7e5` | Exact move |
| `web-builder/frontend/src/App-old.jsx` | [`ui/domains/web-builder/src/App-old.jsx`](../../../ui/domains/web-builder/src/App-old.jsx) | `2a62621bc3aebf837bb93877c8dff7fae1b1f3d5` | Exact move |
| `web-builder/frontend/src/App.jsx` | [`ui/domains/web-builder/src/App.jsx`](../../../ui/domains/web-builder/src/App.jsx) | `ae0eaef732740f9da2de22e7a401734d36e5723e` | Exact move |
| `web-builder/frontend/src/builder/BuilderContext.jsx` | [`ui/domains/web-builder/src/builder/BuilderContext.jsx`](../../../ui/domains/web-builder/src/builder/BuilderContext.jsx) | `bc9569f8976a2eeb87aa482d8aa49aa5c63f3013` | Exact move |
| `web-builder/frontend/src/builder/ComponentRenderer.jsx` | [`ui/domains/web-builder/src/builder/ComponentRenderer.jsx`](../../../ui/domains/web-builder/src/builder/ComponentRenderer.jsx) | `913f734610b2055d71ef681365325d733c320ac2` | Exact move |
| `web-builder/frontend/src/components/Button.jsx` | [`ui/domains/web-builder/src/components/Button.jsx`](../../../ui/domains/web-builder/src/components/Button.jsx) | `f82009ad5ccaa09c96b5ce337c5cf9c0538dc2a1` | Exact move |
| `web-builder/frontend/src/components/Container.jsx` | [`ui/domains/web-builder/src/components/Container.jsx`](../../../ui/domains/web-builder/src/components/Container.jsx) | `9dbdf4e81d14098b3b6d6c73a21ece7ac519f40e` | Exact move |
| `web-builder/frontend/src/components/Grid.jsx` | [`ui/domains/web-builder/src/components/Grid.jsx`](../../../ui/domains/web-builder/src/components/Grid.jsx) | `96894f4e11f3044b01e37e1309ce11a2dd60e402` | Exact move |
| `web-builder/frontend/src/components/Image.jsx` | [`ui/domains/web-builder/src/components/Image.jsx`](../../../ui/domains/web-builder/src/components/Image.jsx) | `54e3bb84e8f79de57d534100f74b8b6fe1e4cc87` | Exact move |
| `web-builder/frontend/src/components/Input.jsx` | [`ui/domains/web-builder/src/components/Input.jsx`](../../../ui/domains/web-builder/src/components/Input.jsx) | `d66964f734a799bddb0ef85066f250642584aba2` | Exact move |
| `web-builder/frontend/src/components/Text.jsx` | [`ui/domains/web-builder/src/components/Text.jsx`](../../../ui/domains/web-builder/src/components/Text.jsx) | `5415eeb407db080a11b111242c6455e38762180e` | Exact move |
| `web-builder/frontend/src/components/index.js` | [`ui/domains/web-builder/src/components/index.js`](../../../ui/domains/web-builder/src/components/index.js) | `42d24559791d7d651529b2144991e8d27ec4a939` | Exact move |
| `web-builder/frontend/src/index.css` | [`ui/domains/web-builder/src/index.css`](../../../ui/domains/web-builder/src/index.css) | `b5c61c956711f981a41e95f7fcf0038436cfbb22` | Exact move |
| `web-builder/frontend/src/main.jsx` | [`ui/domains/web-builder/src/main.jsx`](../../../ui/domains/web-builder/src/main.jsx) | `54b39dd1d900e866bb91ee441d372a8924b9d87a` | Exact move |
| `web-builder/frontend/tailwind.config.js` | [`ui/domains/web-builder/tailwind.config.js`](../../../ui/domains/web-builder/tailwind.config.js) | `1595ec9dc2ba1fc8eb7bebec6838a9623147eee0` | Exact move |
| `web-builder/frontend/vite.config.js` | [`ui/domains/web-builder/vite.config.js`](../../../ui/domains/web-builder/vite.config.js) | `5a33944a9b41b59a9cf06ee4bb5586c77510f06b` | Exact move |
| `web-builder/plan.md` | [`docs/domains/web-builder/plan.md`](../../../docs/domains/web-builder/plan.md) | `4131321575c01dad33a979662075d427536d8d38` | Exact move |

## Verification before merge

Run `npm run install:all`, `npm run build`, `npm test` from Loki, then test the editor in the browser (add, move, edit, delete, responsive preview and save/load) and authenticated API requests against MongoDB. Verify the other domain pages are unaffected. The original plan's remaining development items are not part of this PR.
