import { defineConfig } from 'vite';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  server: {
    port: 5180,
    strictPort: true,
    fs: { deny: ['**/.env*', '**/*.{crt,pem,key}', '**/.git/**', '**/_source/**', '**/templates/**', '**/docs/source/**', '**/tests/source/**', '**/scripts/source/**'] },
    proxy: { '/api': { target: 'http://127.0.0.1:5080', changeOrigin: true } },
  },
});
