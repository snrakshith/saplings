# @saplings/security-primitives

Low-level security library implementations. Existing Defender, Kingsman and Harbor policy services are not replaced.

## Root imports (Node.js)

```ts
import { bcrypt, cors, jwt, helmet, DOMPurify } from '@saplings/security-primitives';
```

All five library families are exposed at the root. Use the DOMPurify subpath directly for browser-only sanitization; the aggregate security root is intentionally Node-only.

```ts
import bcrypt from '@saplings/security-primitives/bcrypt';
import cors from '@saplings/security-primitives/cors';

const hash = await bcrypt.hash(password, 12);
const matches = await bcrypt.compare(password, hash);
const middleware = cors({ origin: 'https://app.example.com', credentials: true });
```

For browser HTML sanitization, import the separate DOMPurify subpath:

```ts
import DOMPurify from '@saplings/security-primitives/dompurify';

if (!DOMPurify.isSupported) throw new Error('DOM sanitization unavailable');
const safe = DOMPurify.sanitize(untrustedHtml);
```

Never render unsanitized Markdown or HTML. In Node, supply a supported, maintained DOM window to the DOMPurify factory and fail closed if unsupported. CORS is not authentication or CSRF protection. Do not enable credentialed wildcard origins. Bcrypt truncates inputs at 72 UTF-8 bytes; reject longer new passwords or use a separately reviewed password hashing scheme. Do not change existing stored hashes. Keep security vendor releases under vulnerability monitoring.

JWT and Helmet use pinned upstream source. Security approval and browser/Node qualification remain required before release.

## JWT and HTTP security headers

```ts
import jwt from '@saplings/security-primitives/jwt';
import helmet from '@saplings/security-primitives/helmet';

app.use(helmet());
const token = jwt.sign({ sub: userId }, signingKey, { algorithm: 'RS256', issuer: issuerId, audience: audienceId, expiresIn: '15m' });
const claims = jwt.verify(token, verificationKey, { algorithms: ['RS256'], issuer: issuerId, audience: audienceId });
```

Use an explicit algorithm allowlist, issuer, audience and appropriate keys. Decoding alone does not verify a token. Helmet is an HTTP header middleware, not a complete authorization policy. Existing Kingsman and Defender policies remain authoritative where already integrated.

## Source layout and licenses

Each library lives directly under `src/`. The package-root LICENSE retains all original upstream copyright and license notices. Module-specific provenance remains in UPSTREAM.md files. Subpath exports are unchanged.
