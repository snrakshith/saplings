// Authorized disposable staging, seeded aggregate-only test data. Never use production.
import http from 'k6/http';
import { check, sleep } from 'k6';
const base = __ENV.STAGING_BASE_URL;
const token = __ENV.STAGING_TOKEN;
const from = Number(__ENV.MINER_FROM);
const to = Number(__ENV.MINER_TO);
const event = __ENV.MINER_EVENT;
const expected = Number(__ENV.MINER_EXPECTED_SUBJECTS);
if (
  __ENV.SAPLING_STAGING_CONFIRM !== 'yes' ||
  !base ||
  !/^https:\/\/[^/?#]+$/.test(base) ||
  !token ||
  !event ||
  !Number.isSafeInteger(from) ||
  !Number.isSafeInteger(to) ||
  to - from !== 86400000 ||
  !Number.isSafeInteger(expected) ||
  expected < 5
)
  throw Error('Configure approved staging origin, operator token and seeded complete UTC day.');
export const options = {
  stages: [
    { duration: '30s', target: 4 },
    { duration: '2m', target: 16 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    checks: ['rate>0.99'],
    'http_req_duration{kind:report}': ['p(95)<4000'],
    'http_req_failed{kind:report}': ['rate<0.01'],
  },
};
export default function () {
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
  const request = {
    action: 'report',
    from,
    to,
    report: {
      id: 'load-qualification',
      type: 'multi-trend',
      series: [{ event, measure: 'subjects' }],
    },
  };
  const response = http.post(base + '/api/services/miner', JSON.stringify(request), {
    headers,
    tags: { kind: 'report' },
    redirects: 0,
    timeout: '5s',
  });
  check(response, {
    'bounded aggregate matches seeded data': (r) => {
      if (r.status !== 200) return false;
      try {
        return r.json('points.0.values.0') === expected;
      } catch {
        return false;
      }
    },
  });
  sleep(1);
}
