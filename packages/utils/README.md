# @saplings/utils

Standalone utilities, without React or application services.

```ts
import { slugify, currency, Decimal, camelCase } from '@saplings/utils';
import { nanoid, customAlphabet } from '@saplings/utils/nanoid';
import lodash from '@saplings/utils/lodash';

slugify('Hello World', { lower: true });
currency(0.1).add(0.2).value;
new Decimal('0.1').plus('0.2').toString();
camelCase('hello-world');
nanoid();
customAlphabet('0123456789', 12)();
lodash.chunk([1, 2, 3], 2);
```

Use subpaths for isolated imports. Lodash is the full CommonJS runtime with upstream declarations; it is not loaded by the utility root. Nano ID has separate browser and Node exports; its non-secure subpath is for fixtures only. Currency uses integer minor units within the safe integer range; use Decimal for arbitrary precision. Existing uikit APIs remain unchanged. See UPSTREAM.md, src/vendor/lodash/UPSTREAM.md and the consolidation tracker for provenance and remaining work.
