# @saplings/security-primitives

Low-level security library implementations. Existing Defender, Kingsman and Harbor policy services are not replaced.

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

JWT and Helmet source integration remain pending. Security approval and browser/Node qualification are required before release.
