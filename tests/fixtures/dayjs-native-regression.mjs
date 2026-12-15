import assert from 'node:assert/strict';
import dayjs from '@saplings/utils/dayjs';
import { dayjs as rootDayjs } from '@saplings/utils';
import utc from '@saplings/utils/dayjs/plugin/utc';
import timezone from '@saplings/utils/dayjs/plugin/timezone';
import customParseFormat from '@saplings/utils/dayjs/plugin/customParseFormat';
import '@saplings/utils/dayjs/locale/fr';

assert.equal(dayjs, rootDayjs);
dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);
assert.equal(dayjs('2026-01-31').add(1, 'month').format('YYYY-MM-DD'), '2026-02-28');
assert.equal(dayjs('31/02/2026', 'DD/MM/YYYY', true).isValid(), false);
const instant = dayjs.utc('2026-01-01T00:00:00Z');
const india = instant.tz('Asia/Kolkata');
assert.equal(india.format('HH:mm Z'), '05:30 +05:30');
assert.equal(india.utcOffset(), 330);
assert.equal(india.valueOf(), instant.valueOf());
assert.equal(
  instant.tz('America/New_York').format('YYYY-MM-DD HH:mm Z'),
  '2025-12-31 19:00 -05:00',
);
assert.equal(dayjs.utc('2026-07-01T00:00:00Z').tz('America/New_York').utcOffset(), -240);
assert.equal(instant.tz('Asia/Kolkata', true).format('HH:mm Z'), '00:00 +05:30');
assert.equal(dayjs.tz('2026-01-01 05:30', 'Asia/Kolkata').valueOf(), instant.valueOf());
assert.equal(dayjs('2026-01-01').locale('fr').format('MMMM'), 'janvier');
console.log('Native Day.js package regression passed in ' + process.env.TZ);
