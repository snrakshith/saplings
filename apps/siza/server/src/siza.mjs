import rateLimit from 'express-rate-limit';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import express from 'express';
import { domains, resolveRoute } from './domains.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = path.resolve(root, '../ui/dist');
const app = express();
app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: 'draft-7', legacyHeaders: false }));

// Governance retains development-only tenant headers: never enable it in production.
const gatewayHost = process.env.SIZA_HOST || '127.0.0.1';
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const governanceEnabled = process.env.SIZA_ENABLE_DEV_GOVERNANCE === '1' &&
  process.env.NODE_ENV !== 'production' && loopback.has(gatewayHost);
const children = new Map();
const domainEnvKeys = ['MONGODB_URI', 'DATABASE_URL', 'JWT_SECRET', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_SESSION_TOKEN', 'LOCAL_STORAGE_PATH', 'CORS_ORIGIN', 'CLIENT_URL'];
for (const domain of domains) {
  if (domain.developmentOnly && !governanceEnabled) continue;
  const env = { ...process.env, PORT: String(domain.port), HOST: '127.0.0.1', SIZA_INTERNAL: '1' };
  if(domain.id!=='business-suite')for(const key of Object.keys(env))if(key.startsWith('SIZA_IDENTITY_')||key==='SIZA_ALLOW_LOCAL_IDENTITY')delete env[key];
  for(const key of Object.keys(env))if(key.startsWith('SIZA_EVENT_KEY_')&&domain.id!=='business-suite'&&key!=='SIZA_EVENT_KEY_'+domain.id.toUpperCase())delete env[key];
  for (const key of domainEnvKeys) {
    delete env[key];
    const value = process.env['SIZA_' + domain.id.replaceAll('-', '_').toUpperCase() + '_' + key];
    if (value !== undefined) env[key] = value;
  }
  if (domain.developmentOnly) {
    delete env.ALLOW_INSECURE_DEV_AUTH;
    delete env.DEV_TENANT_ID;
    const tenant = process.env['SIZA_' + domain.id.toUpperCase() + '_DEV_TENANT_ID'];
    if (tenant !== undefined) env.DEV_TENANT_ID = tenant;
  }
  // Web Builder uses MONGO_URI rather than MONGODB_URI.
  if (domain.id === 'web-builder') {
    delete env.MONGO_URI;
    if (process.env.SIZA_WEB_BUILDER_MONGO_URI !== undefined) env.MONGO_URI = process.env.SIZA_WEB_BUILDER_MONGO_URI;
  }
  const child = spawn(process.execPath, domain.args, { cwd: path.resolve(root, domain.cwd), env, stdio: 'inherit' });
  children.set(domain.id, child);
  child.on('error', error => console.error('[siza:' + domain.id + ']', error.message));
  child.on('exit', (code, signal) => {
    children.delete(domain.id);
    console.error('[siza:' + domain.id + '] exited', code ?? signal);
  });
}
const hopByHop = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','proxy-connection']);
function cleanHeaders(headers) {
  const result = { ...headers };
  const nominated = String(headers.connection || '').toLowerCase().split(',').map(s => s.trim());
  for (const name of [...hopByHop, ...nominated]) delete result[name];
  return result;
}
app.use((req, res, next) => {
  const match = resolveRoute(req.originalUrl);
  if (!match) {
    if (/^\/(?:api|typeform\/api|lms\/api|notes\/api|content-studio\/api|web-builder\/api|business-suite\/api|(?:business-suite\/)?governance\/(?:consent|compliance)\/(?:v1|health))(?:\/|\?|$)/.test(req.originalUrl)) return res.status(404).json({ error: 'API endpoint not found' });
    return next();
  }
  if (match.domain.developmentOnly && (!governanceEnabled || !loopback.has(req.socket.remoteAddress))) {
    return res.status(503).json({ error: 'Governance is disabled: local development only; verified identity is required for production' });
  }
  const headers = cleanHeaders(req.headers);
  for (const key of Object.keys(headers)) if (key === 'forwarded' || key.startsWith('x-forwarded-')) delete headers[key];
  headers['x-forwarded-for'] = req.socket.remoteAddress || '';
  headers['x-forwarded-proto'] = req.socket.encrypted ? 'https' : 'http';
  headers['x-forwarded-host'] = req.headers.host || '';
  const upstream = http.request({ hostname: '127.0.0.1', port: match.domain.port, method: req.method, path: match.path, headers }, response => {
    res.writeHead(response.statusCode || 502, cleanHeaders(response.headers));
    response.pipe(res);
  });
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
