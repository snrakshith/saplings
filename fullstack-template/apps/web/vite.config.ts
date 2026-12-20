import {defineConfig} from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
 plugins:[react()],
 server:{host:'0.0.0.0',port:5173,proxy:{'/api':{target:process.env.VITE_DEV_API_ORIGIN || 'http://localhost:4000',changeOrigin:true},'/health':{target:process.env.VITE_DEV_API_ORIGIN || 'http://localhost:4000',changeOrigin:true}}},
 build:{target:'es2022',sourcemap:'hidden',rollupOptions:{output:{manualChunks:{vendor:['react','react-dom','react-router-dom'],query:['@tanstack/react-query']}}}},
 test:{environment:'jsdom',setupFiles:['./src/tests/setup.ts'],include:['src/**/*.test.{ts,tsx}'],css:true},
});
