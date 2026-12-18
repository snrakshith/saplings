import {
  slugify,
  currency,
  Decimal,
  camelCase,
  lodash,
  marked,
  RRule,
  RRuleSet,
  rrule,
  rrulestr,
  dayjs,
  nanoid,
  QRCode,
  Chance,
  createHttpError,
} from '@saplings/utils';
import { bcrypt, cors, jwt, helmet, DOMPurify } from '@saplings/security';

const slug: string = slugify('Hello world');
const amount: number = currency(0.1).add(0.2).value;
const decimal: string = new Decimal('0.1').plus('0.2').toString();
const camel: string = camelCase('hello-world');
const chunks: number[][] = lodash.chunk([1, 2, 3], 2);
const html: string = marked('# Heading', { async: false });
const rule = new RRule({ freq: RRule.WEEKLY, count: 2 });
const rules = new RRuleSet();
rules.rrule(rule);
const dates: Date[] = rrule.rrulestr('FREQ=DAILY;COUNT=2').all();
const parsed: Date[] = rrulestr('FREQ=DAILY;COUNT=2').all();
const date: string = dayjs().format();
const id: string = nanoid();
const svg: Promise<string> = QRCode.toString('test', { type: 'svg' });
const hash: string = bcrypt.hashSync('test', 4);
const middleware = cors({ origin: 'https://example.com' });
const token: string = jwt.sign({ sub: 'user' }, 'test-key', { algorithm: 'HS256' });
const headers = helmet();
const safe: string = DOMPurify.sanitize('<b>test</b>');
const generated: number = new Chance(42).integer({ min: 1, max: 2 });
const errorStatus: number = createHttpError(404).status;
void [
  generated,
  errorStatus,
  slug,
  amount,
  decimal,
  camel,
  chunks,
  html,
  dates,
  parsed,
  date,
  id,
  svg,
  hash,
  middleware,
  token,
  headers,
  safe,
];
