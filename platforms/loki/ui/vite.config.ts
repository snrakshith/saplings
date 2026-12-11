import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: { dedupe: ['react','react-dom','react-router','react-router-dom','styled-components'] },
  server: {
    port: 3000,
    strictPort: true,
    proxy: Object.fromEntries(['/api','/typeform/api','/lms/api','/notes/api','/content-studio/api','/content-studio/health','/web-builder/api','/business-suite/api','/business-suite/health','/business-suite/governance/consent/v1','/business-suite/governance/consent/health','/business-suite/governance/compliance/v1','/business-suite/governance/compliance/health'].map(prefix => [prefix,{target:'http://127.0.0.1:5000',changeOrigin:true}])),
  },
});
