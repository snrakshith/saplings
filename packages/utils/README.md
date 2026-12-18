# @saplings/utils

Standalone utilities, without React or application services.

## Root imports

```ts
import {
  slugify, currency, Decimal, camelCase, marked, lodash,
  rrule, RRule, RRuleSet, rrulestr, dayjs, nanoid, QRCode,
} from '@saplings/utils';
```

The root exposes all ten library families. QRCode and Nano ID use platform-specific subpath resolution. Existing individual subpaths remain available; prefer them when only one library is needed.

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

Use subpaths for isolated imports. Lodash is the full CommonJS runtime with upstream declarations; it is not loaded by the utility root. Nano ID has separate browser and Node exports; its non-secure subpath is for fixtures only. Currency uses integer minor units within the safe integer range; use Decimal for arbitrary precision. Existing uikit APIs remain unchanged. See UPSTREAM.md, src/lodash/UPSTREAM.md and the consolidation tracker for provenance and remaining work.

## Markdown, recurrence, QR codes and dates

```ts
import { marked } from '@saplings/utils/marked';
import { RRule, rrulestr } from '@saplings/utils/rrule';
import QRCode from '@saplings/utils/qrcode';
import dayjs from '@saplings/utils/dayjs';
import utc from '@saplings/utils/dayjs/plugin/utc';
import timezone from '@saplings/utils/dayjs/plugin/timezone';
import '@saplings/utils/dayjs/locale/fr';

dayjs.extend(utc);
dayjs.extend(timezone);
const html = marked('# Hello'); // sanitize untrusted HTML before rendering
const rule = rrulestr('FREQ=WEEKLY;COUNT=3;BYDAY=TU', { dtstart: new Date('2026-01-06T09:00:00Z') });
const svg = await QRCode.toString('https://example.com', { type: 'svg' });
```

Day.js includes all upstream plugin and locale sources at the pinned revision. QRCode exposes the server renderer on Node and a browser-only renderer under the browser condition or explicit browser subpath. The optional Shift-JIS helper is exported separately. Bound recurrence expansion for untrusted rules and prefer explicit timezones. Library APIs are imported; command-line tools are not included.

## Source layout and licenses

Each library lives directly under `src/`. The package-root LICENSE retains all original upstream copyright and license notices. Module-specific provenance remains in UPSTREAM.md files. Subpath exports are unchanged.

## Seeded data generation and HTTP errors

Import `Chance` or `createHttpError` from the root, or use the CommonJS/ESM-compatible subpaths `@saplings/utils/chance` and `@saplings/utils/http-errors`. Each module retains its original implementation, declarations, README and upstream license under `src/`.

## Search

Use `@saplings/utils/search` for local ranked search, facets, provider contracts, memory indexing and the SQLite FTS5 adapter. The root also exposes a `search` namespace. SQLite adapters accept a database injected by the server; they do not import a Node driver. The timing functions live in the same package and remain shared with UIKit.

```ts
import { search, filterFacets, createMemorySearchProvider, debounce } from '@saplings/utils/search';

const hits = search([{ title: 'First project' }], 'first', {
  fields: (item) => [item.title],
});
```

Use only authorized datasets; indexed search must enforce tenant and reader scope. See [search module documentation](./docs/search/README.md) for memory, provider and SQLite examples. There is no dependency on UIKit, React or an application runtime.
