import { requestContext, noStore, getRequestContext } from '../generated/middleware/dist/index.js';
import rateLimit from 'express-rate-limit';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import express from 'express';
import { domains, resolveRoute } from './domains.mjs';
import {safeProxyPath,readiness,scopedEnvironment} from './release-policy.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(root, '../ui/dist');
const app = express();
app.use(requestContext());
app.use(/^\/(?:api|typeform\/api|lms\/api|notes\/api|content-studio\/api|web-builder\/api|business-suite\/api|(?:business-suite\/)?governance\/(?:consent|compliance)\/(?:v1|health))(?:\/|$)/, noStore());
app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

// Governance retains development-only tenant headers: never enable it in production.
const gatewayHost = process.env.SIZA_HOST || '127.0.0.1';
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const governanceEnabled = process.env.SIZA_ENABLE_DEV_GOVERNANCE === '1' &&
  process.env.NODE_ENV !== 'production' && loopback.has(gatewayHost);
const children = new Map();
const domainEnvKeys = ['MONGODB_URI', 'MONGO_URI', 'DATABASE_URL', 'JWT_SECRET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'LOCAL_STORAGE_PATH', 'CORS_ORIGIN', 'CLIENT_URL'];
for (const domain of domains) {
  if (domain.developmentOnly && !governanceEnabled) continue;
  const env = {...scopedEnvironment(process.env,domain.id,domainEnvKeys),PORT:String(domain.port),HOST:'127.0.0.1',SIZA_INTERNAL:'1'};
  if (domain.developmentOnly) {
    delete env.ALLOW_INSECURE_DEV_AUTH;
    delete env.DEV_TENANT_ID;
    const tenant = process.env['SIZA_' + domain.id.toUpperCase() + '_DEV_TENANT_ID'];
    if (tenant !== undefined) env.DEV_TENANT_ID = tenant;
  }
  const child = spawn(process.execPath, domain.args, { cwd: path.resolve(root, domain.cwd), env, stdio: 'inherit' });
  children.set(domain.id, child);
  child.on('error', error => console.error('[siza:' + domain.id + ']', error.message));
  child.on('exit', (code, signal) => {
    children.delete(domain.id);
    console.error('[siza:' + domain.id + '] exited', code ?? signal);
  });
}
app.get('/healthz',(_req,res)=>res.set('Cache-Control','no-store').json({status:'alive'}));
app.get('/readyz',async(_req,res)=>{
 const checks=[['platform',5101,'/api/health'],['forma',5102,'/api/health'],['lms',5103,'/health'],['cms',5106,'/health'],['business-suite',5108,'/health'],['web-builder',5107,'/api/health']];
 const probes=Object.fromEntries(await Promise.all(checks.map(async([id,port,path])=>{
  try{const response=await fetch('http://127.0.0.1:'+port+path,{signal:AbortSignal.timeout(2000),redirect:'error'});return [id,response.ok];}catch{return [id,false];}
 })));
 const state=readiness({expected:domains.filter(d=>!d.developmentOnly||governanceEnabled).map(d=>d.id),running:[...children.keys()],probes,uiBuilt:existsSync(path.join(dist,'index.html'))});
 res.set('Cache-Control','no-store').status(state.ready?200:503).json({status:state.ready?'ready':'not_ready',...state});
});
const hopByHop = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','proxy-connection']);
function cleanHeaders(headers) {
  const result = { ...headers };
  const nominated = String(headers.connection || '').toLowerCase().split(',').map(s => s.trim());
  for (const name of [...hopByHop, ...nominated]) delete result[name];
  return result;
}
app.use((req, res, next) => {
  if(!safeProxyPath(req.originalUrl))return res.status(400).json({error:'invalid_request_path'});
  const match = resolveRoute(req.originalUrl);
  if (!match) {
    if (/^\/(?:api|typeform\/api|lms\/api|notes\/api|content-studio\/api|web-builder\/api|business-suite\/api|(?:business-suite\/)?governance\/(?:consent|compliance)\/(?:v1|health))(?:\/|\?|$)/.test(req.originalUrl)) return res.status(404).json({ error: 'API endpoint not found' });
    return next();
  }
  if (match.domain.developmentOnly && (!governanceEnabled || !loopback.has(req.socket.remoteAddress))) {
    return res.status(503).json({ error: 'Governance is disabled: local development only; verified identity is required for production' });
  }
  const headers = cleanHeaders(req.headers);
  headers['x-request-id'] = getRequestContext(req).requestId;
  for (const key of Object.keys(headers)) if (key === 'forwarded' || key.startsWith('x-forwarded-')) delete headers[key];
  headers['x-forwarded-for'] = req.socket.remoteAddress || '';
  headers['x-forwarded-proto'] = req.socket.encrypted ? 'https' : 'http';
  headers['x-forwarded-host'] = req.headers.host || '';
  const upstream = http.request({ hostname: '127.0.0.1', port: match.domain.port, method: req.method, path: match.path, headers }, response => {
    const outgoing = cleanHeaders(response.headers);
    outgoing['x-request-id'] = getRequestContext(req).requestId;
    outgoing['cache-control'] = 'no-store';
    res.writeHead(response.statusCode || 502, outgoing);
    response.pipe(res);
  });
  upstream.setTimeout(30000,()=>upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', error => {
    console.error('[siza:' + match.domain.id + '] proxy:', error.message);
    if (!res.headersSent) res.status(502).json({ error: 'Domain API unavailable' });
    else res.destroy(error);
  });
  req.on('aborted', () => upstream.destroy());
  res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
  req.pipe(upstream);
});
if (existsSync(path.join(dist, 'index.html'))) {
  app.use(express.static(dist, { index: false }));
  app.get('*', (req, res, next) => {
    if (path.extname(req.path)) return next();
    res.sendFile(path.join(dist, 'index.html'));
  });
}
const server = app.listen(Number(process.env.SIZA_PORT || 5000), process.env.SIZA_HOST || '127.0.0.1', () => console.log('Siza listening on', server.address()));
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.close();
  for (const child of children.values()) child.kill('SIGTERM');
  const timer = setTimeout(() => {
    for (const child of children.values()) child.kill('SIGKILL');
    server.closeAllConnections?.();
  }, 5000);
  timer.unref();
}
server.on('error', error => { console.error(error); process.exitCode = 1; stop(); });
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
