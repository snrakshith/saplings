import { defineConfig } from '@playwright/test';

const uri = process.env.SAP_TEST_MONGO_URI;
const password = process.env.SAP_BROWSER_TEST_PASSWORD;
if (uri !== 'mongodb://127.0.0.1:27017/?replicaSet=saprs' || !password || password.length < 12) {
  throw new Error('Real browser qualification requires the disposable local saprs replica set and a generated fixture password');
}

export default defineConfig({
  testDir: './tests/browser-real',
  workers: 1,
  timeout: 120_000,
  use: { baseURL: 'http://127.0.0.1:5080', browserName: 'chromium' },
  webServer: {
    command: 'npm run start',
    url: 'http://127.0.0.1:5080/api/ready',
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      NODE_ENV: 'test',
      SAP_HOST: '127.0.0.1',
      SAP_PORT: '5080',
      SAP_MONGO_URI: uri,
      SAP_MONGO_DB: 'sap_browser_qualification',
      SAP_BOOTSTRAP_TENANT: 'local',
      SAP_BOOTSTRAP_EMAIL: 'owner@example.invalid',
      SAP_BOOTSTRAP_PASSWORD: password,
    },
  },
});
