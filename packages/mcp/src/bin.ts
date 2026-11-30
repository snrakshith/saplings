#!/usr/bin/env node
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createLocalHttpApp } from './http.js';
import { createSaplingsServer } from './server.js';

const args = process.argv.slice(2);
if (args.length === 0 || (args.length === 1 && args[0] === '--stdio')) {
  const handle = serveStdio(createSaplingsServer);
  process.once('SIGINT', () => void handle.close());
  process.once('SIGTERM', () => void handle.close());
} else if (args[0] === '--http' && args.length <= 2) {
  const port = Number(args[1] ?? 3847);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Invalid local HTTP port');
  }
  const listener = createLocalHttpApp().listen(port, '127.0.0.1');
  process.once('SIGINT', () => listener.close());
  process.once('SIGTERM', () => listener.close());
} else {
  console.error('Usage: saplings-mcp [--stdio | --http [port]]');
  process.exitCode = 1;
}
