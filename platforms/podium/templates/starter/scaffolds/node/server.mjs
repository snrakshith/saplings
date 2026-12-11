import { createServer } from 'node:http';
import { health } from './health.mjs';
createServer((req, res) => {
  if (req.method !== 'GET' || req.url !== '/health') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(health()));
}).listen(3000, '127.0.0.1');
