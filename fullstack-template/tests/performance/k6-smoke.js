import http from 'k6/http';
import {check,sleep} from 'k6';
export const options={stages:[{duration:'15s',target:10},{duration:'30s',target:10},{duration:'15s',target:0}],thresholds:{http_req_failed:['rate<0.02'],http_req_duration:['p(95)<500']}};
const root=__ENV.API_TEST_ORIGIN||'http://localhost:4000';
export default function(){const res=http.get(`${root}/health/live`);check(res,{'healthy':r=>r.status===200});sleep(1);}
