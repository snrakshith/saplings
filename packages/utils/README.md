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
