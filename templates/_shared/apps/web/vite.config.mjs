import { defineConfig } from 'vite';
const port = Number(process.env.PORT ?? '3000');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid API port');
const target = 'http://127.0.0.1:' + port;
export default defineConfig({
  server: { host: '127.0.0.1', proxy: { '/api': target, '/healthz': target } },
});
