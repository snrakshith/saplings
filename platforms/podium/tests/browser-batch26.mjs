import assert from 'node:assert/strict';
import { writeFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { createRemoteConfig } from '../../packages/remote-config/dist/index.js';
import { InMemoryStore } from '../../packages/sdk/dist/index.js';

const scope = { projectId: 'app', tenantId: 'alpha', environment: 'production' };
const author = { ...scope, actorId: 'author', permissions: ['config:read', 'config:edit'] };
const reviewer = { ...scope, actorId: 'reviewer', permissions: ['config:read', 'config:review'] };
const key = 'feature-rollout',
  policy = (percentage) => ({ enabled: true, percentage, minimumVersion: '1.0.0', rules: [] });
let clock = Date.now();
const config = createRemoteConfig({
  store: new InMemoryStore(),
  publicTenantId: 'public-app',
  now: () => clock,
  releaseAuthorization: async (_scope, id) => id === 'reviewer',
  definitions: { [key]: { audience: 'signed-in', validate: () => true } },
});
const initial = await config.saveDraft(author, key, policy(10), 0);
await config.submit(author, key, initial.number);
await config.approve(reviewer, key, initial.number);
const root = fileURLToPath(new URL('../', import.meta.url));
const filename = 'batch26-fixture-' + randomUUID() + '.html',
  fixture = root + filename;
let vite, browser;
try {
  await writeFile(
    fixture,
    '<!doctype html><html><body><div id="root"></div><script type="module">import React from "react";import {createRoot} from "react-dom/client";import {MurphiThemeProvider} from "@saplings/murphi-ui";import {RemoteConfig} from "/src/web/services/RemoteConfig.tsx";const request=async(path,body)=>{const r=await fetch("/batch26-api"+path,{method:body?"POST":"GET",headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.error);return data};createRoot(document.getElementById("root")).render(React.createElement(MurphiThemeProvider,null,React.createElement(RemoteConfig,{request})));</script></body></html>',
    { flag: 'wx' },
  );
  vite = await createServer({
    root,
    configFile: false,
    esbuild: { jsx: 'automatic' },
    server: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  await vite.listen();
  const addr = vite.httpServer.address();
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  async function open(actor) {
    const context = await browser.newContext({ timezoneId: 'UTC' }),
      page = await context.newPage();
    await page.route('**/batch26-api/**', async (route) => {
      try {
        const req = route.request(),
          path = new URL(req.url()).pathname;
        let result;
        if (path === '/batch26-api/config')
          result = { documents: [{ key, audience: 'signed-in' }] };
        else if (path === '/batch26-api/config/' + key) {
          if (req.method() === 'GET')
            result = {
              ...(await config.history(actor, key)),
              release: await config.releaseStatus(actor, key),
              timeline: await config.timeline(actor, key),
            };
          else {
            const b = req.postDataJSON();
            switch (b.action) {
              case 'save':
                result = await config.saveDraft(actor, key, b.value, b.revision);
                break;
              case 'submit':
                result = await config.submit(actor, key, b.revision);
                break;
              case 'schedule':
                result = await config.schedule(actor, key, b.revision, b.due, b.stages);
                break;
              case 'halt-release':
                result = await config.stopRelease(actor, key, b.requestId, 'halted');
                break;
              case 'restore':
                result = await config.restore(actor, key, b.from, b.revision, b.expectedPublished);
                break;
              default:
                throw Error('Unexpected action');
            }
          }
        } else throw Error('Unexpected route');
        await route.fulfill({ status: 200, json: result });
      } catch (e) {
        await route.fulfill({ status: 409, json: { error: String(e.message) } });
      }
    });
    await page.goto('http://127.0.0.1:' + addr.port + '/' + filename);
    await page.getByRole('heading', { name: 'Remote Config', exact: true }).waitFor();
    return page;
  }
  const a = await open(author);
  await a.getByLabel('Draft JSON', { exact: true }).fill(JSON.stringify(policy(25)));
  await a.getByRole('button', { name: 'Save draft', exact: true }).click();
  await a.getByRole('button', { name: 'Submit for review', exact: true }).click();
  await a.getByText(/Latest 2 \(submitted\)/).waitFor();
  const b = await open(reviewer);
  const due = Math.ceil((Date.now() + 120000) / 60000) * 60000;
  await b.getByLabel('Publish at (local time)').fill(new Date(due).toISOString().slice(0, 16));
  await b
    .getByLabel(/Additional stages/)
    .fill(JSON.stringify([{ at: due + 60000, percentage: 50 }]));
  await b.getByRole('button', { name: 'Approve and schedule', exact: true }).click();
  await b.getByText(/Release pending/).waitFor();
  clock = due;
  await config.runDueRelease(scope, key);
  assert.equal((await config.read(scope, key, 'signed-in')).value.percentage, 25);
  await b.reload();
  await b.getByRole('button', { name: 'Halt future rollout stages' }).click();
  await b.getByText(/Release halted/).waitFor();
  clock = due + 60000;
  await config.runDueRelease(scope, key);
  assert.equal((await config.read(scope, key, 'signed-in')).value.percentage, 25);
  await a.reload();
  await a
    .getByRole('listitem')
    .filter({ hasText: /Revision 1 · published/ })
    .getByRole('button', { name: 'Restore as draft' })
    .click();
  await a.getByText(/Latest 3 \(draft\)/).waitFor();
  assert.equal((await config.history(author, key)).versions[0].value.percentage, 10);
  assert.equal((await config.read(scope, key, 'signed-in')).value.percentage, 25);
  console.log('Batch 26 staged release component/browser fixture passed');
} finally {
  await browser?.close();
  await vite?.close();
  await rm(fixture, { force: true });
}
