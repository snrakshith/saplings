import assert from 'node:assert/strict';
import { randomBytes,generateKeyPairSync } from 'node:crypto';
import {InMemoryStorage} from '@saplings/sdk';
import {createExpoOtaDriver} from '../dist/server/flow/ota-driver.js';
import {runRuntimeOperation} from '../dist/server/delivery/runtime-worker.js';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createConsoleApp } from '../dist/server/app.js';
import { ConsoleStore } from '../dist/server/store.js';

const store = new ConsoleStore(':memory:');
const token = randomBytes(32).toString('base64url');
for (const project of ['alpha', 'beta']) {
  store.addProject({
    id: project,
    name: project === 'alpha' ? 'Alpha workspace' : 'Beta workspace',
  });
}
let fixtureOperation;
const fixtureScope={projectId:'alpha',tenantId:'north',environment:'test'};
const sameScope=s=>s.projectId===fixtureScope.projectId&&s.tenantId===fixtureScope.tenantId&&s.environment===fixtureScope.environment;
const otaStorage=new InMemoryStorage(),otaKey=generateKeyPairSync('rsa',{modulusLength:2048}),otaPublicKey=otaKey.publicKey.export({format:'pem',type:'spki'}),otaPrivateKey=otaKey.privateKey.export({format:'pem',type:'pkcs8'});
const otaBinding={host:'ota.example.org',scope:fixtureScope,profileId:'fixture-mobile',repository:'owner/repo',platform:'android',channel:'test',runtimeVersion:'1.0',keyId:'root',publicKey:otaPublicKey};
const ota=store.createDevelopmentOtaRollout(otaStorage,[otaBinding]);
const server = createConsoleApp({
  deliveryOtaRollout:ota.port,
  store,
  token,
  async deliveryObservation(scope,domain){if(scope.environment!=='test')throw Error('Fixture unavailable');return {scope,domain,mode:'fixture',observedAt:Date.now(),resources:sameScope(scope)&&domain==='altair'&&fixtureOperation?[{operationId:fixtureOperation.id,kind:'database',state:'degraded',cpuPercent:25,memoryMiB:512,storageGiB:3,usageHistory:[{at:Date.now()-1000,cpuPercent:0,memoryMiB:256,storageGiB:null}]}]:[]};},
  async deliveryDiagnostics(scope,operation){if(!sameScope(scope)||operation.id!==fixtureOperation?.id)throw Error('Fixture unavailable');return {scope,operationId:operation.id,revision:operation.revision,mode:'fixture',observedAt:Date.now(),events:[{sequence:1,at:operation.createdAt,code:'health-check-failed'}]};},
  webRoot: fileURLToPath(new URL('../dist/web/', import.meta.url)),
}).listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const project = page.getByLabel('Workspace project', { exact: true });
  const tenant = page.getByLabel('Workspace tenant', { exact: true });
  const environment = page.getByLabel('Workspace environment', { exact: true });
  const unlock = async () => {
    await page.getByLabel('Console access token').fill(token);
    await button('Unlock console').click();
    await project.waitFor();
  };
  const overflow = async (label) => {
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        label + ' horizontal overflow at ' + width,
      );
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  };
  await page.goto('http://127.0.0.1:' + server.address().port);
  await unlock();
  for (const id of ['alpha', 'beta']) {
    await project.selectOption(id);
    for (const [key, name] of [
      ['north', 'North'],
      ['south', 'South'],
    ]) {
      await page
        .getByRole('navigation', { name: 'Tenants', exact: true })
        .getByRole('button', { name: 'Add tenant', exact: true })
        .click();
      await page.getByLabel('Name', { exact: true }).fill(name);
      await page.getByLabel('Key', { exact: true }).fill(key);
      await page.getByLabel('Kingsman issuer base URL').fill('https://auth.example.invalid');
      await button('Create tenant draft').click();
      await page.getByRole('navigation', { name: 'Tenant settings' }).waitFor();
    }
  }
  await project.selectOption('alpha');
  await environment.selectOption('staging');
  await tenant.selectOption('south');
  assert.equal(await environment.inputValue(), 'staging');
  await project.selectOption('beta');
  await environment.selectOption('production');
  await project.selectOption('alpha');
  assert.equal(await environment.inputValue(), 'staging');
  await page.getByRole('link', { name: 'Skip to workspace' }).focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'workspace');
  await button('Use dark theme').click();
  assert.equal(await page.locator('.console-layout').getAttribute('data-theme'), 'dark');
  assert.equal(
    await page.locator('.console-layout').evaluate((el) => getComputedStyle(el).colorScheme),
    'dark',
  );
  await overflow('dark workspace');
  await button('Use light theme').click();
  await page
    .getByRole('navigation', { name: 'Tenants' })
    .getByRole('button', { name: 'North', exact: true })
    .click();
  await page.getByRole('button', { name: 'Open Overview in workspace' }).click();
  await page.getByRole('heading', { name: 'Project workspace overview' }).waitFor();
  await overflow('project overview');
  const tools = page.getByRole('navigation', { name: 'Project tools' });
  await tools.getByRole('button', { name: 'Open Kingsman in workspace' }).click();
  await page.getByRole('heading', { name: 'Kingsman identity', exact: true }).waitFor();
  assert.equal(
    await tools
      .getByRole('button', { name: 'Open Kingsman in workspace' })
      .getAttribute('aria-current'),
    'page',
  );
  await page.getByLabel('Find project or tenant').fill('beta');
  assert.equal(
    await page
      .getByRole('navigation', { name: 'Projects', exact: true })
      .getByRole('button', { name: /Alpha workspace/ })
      .count(),
    0,
  );
  await page.getByLabel('Find project or tenant').clear();
  await button('Hide navigation').click();
  assert.equal(await tools.isVisible(), false);
  await button('Show navigation').click();
  assert.equal(await tools.isVisible(), true);
  for (const [tab, heading] of [
    ['Kingsman', 'Kingsman identity'],
    ['Harbor', 'Harbor routing'],
    ['Remote Config', 'Remote configuration workspace'],
    ['Miner', 'Product intelligence workspace'],
    ['Operations', 'Application service workspace'],
  ]) {
    await button(tab).click();
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    assert.equal(await environment.inputValue(), 'staging');
    await overflow(tab);
  }
  await page.getByText(/No service targets configured for this tenant/).waitFor();
  assert.equal(await button('Connect service').isDisabled(), true);
  await button('Refresh targets').click();
  await page.getByText(/No service targets configured for this tenant/).waitFor();
  assert.equal(await page.getByLabel('Application operator token').isDisabled(), true);
  // Canonical delivery tabs, keyboard navigation and tenant/environment isolation.
  await page.getByLabel('Find project tools').fill('delivery');
  await tools.getByRole('button',{name:'Open Altair in workspace'}).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading',{name:'Altair — data services'}).waitFor();
  const altair=page.getByRole('region',{name:'Altair data services'});
  await altair.getByText('No matching operations.',{exact:true}).waitFor();
  await overflow('Altair');
  await environment.selectOption('test');
  await tools.getByRole('button',{name:'Open Altair in workspace'}).click();
  await altair.getByText('No matching operations.',{exact:true}).waitFor();
  const scope=fixtureScope;
  const profiles=altair.getByRole('region',{name:'Altair service profiles'});
  await profiles.locator('summary').filter({hasText:'Register service'}).click();
  await profiles.getByLabel('Service ID').fill('orders');
  await profiles.getByLabel('Service name').fill('Orders service');
  await profiles.getByLabel('Repository (owner/repo)').fill('Owner/Orders');
  await profiles.getByRole('button',{name:'Register service',exact:true}).click();
  await profiles.getByRole('option',{name:'Orders service (orders)'}).waitFor({state:'attached'});
  await profiles.getByLabel('Service for next request').selectOption('orders');
  await altair.getByLabel('Resource name').fill('fixture-database');
  await altair.getByRole('button',{name:'Prepare operation plan',exact:true}).click();
  assert.equal(JSON.parse(await altair.getByLabel('Operation plan').inputValue()).spec.serviceId,'orders');
  const operation=store.runtimeOperations.request(scope,'altair','fixture-editor','browser-database-key-001',{kind:'database',name:'fixture-database',spec:{engine:'postgres',plan:'dev',storageGiB:10,serviceId:'orders'}});
  store.runtimeOperations.transition(scope,'altair',operation.id,1,'fixture-operator','approve');
  const claimed=store.runtimeOperations.claim(scope,'altair','fixture-worker');
  assert.equal(claimed.operation.id,operation.id);
  fixtureOperation=store.runtimeOperations.settle(scope,'altair',operation.id,claimed.token,'fixture-worker','succeeded');
  await altair.getByRole('button',{name:'Refresh operations',exact:true}).click();
  const observed=altair.getByRole('region',{name:'Provider resource inventory'});
  await observed.getByRole('table',{name:'Observed resources (filtered snapshot, up to 100)'}).getByText('fixture-database',{exact:false}).waitFor();
  await observed.getByLabel('Observed metric').selectOption('memoryMiB');
  await observed.getByRole('img',{name:'Observed Memory usage (MiB)'}).waitFor();
  await observed.getByLabel('Usage history resource').selectOption(fixtureOperation.id);
  await observed.getByRole('table',{name:'Provider usage history'}).getByText('256',{exact:true}).waitFor();
  await observed.getByLabel('Search observed resources').fill('no-match');
  await observed.getByText('No resources match the current filters.').waitFor();
  await observed.getByRole('button',{name:'Clear inventory filters'}).focus();
  await page.keyboard.press('Enter');
  await observed.getByRole('table',{name:'Observed resources (filtered snapshot, up to 100)'}).getByText('fixture-database',{exact:false}).waitFor();
  await observed.getByLabel('Resource state').selectOption('ready');
  await observed.getByText('No resources match the current filters.').waitFor();
  await observed.getByLabel('Resource state').selectOption('degraded');
  await observed.getByRole('table',{name:'Observed resources (filtered snapshot, up to 100)'}).getByText('fixture-database',{exact:false}).waitFor();
  await altair.getByRole('button',{name:'View details',exact:true}).click();
  await altair.getByRole('button',{name:'Show runtime diagnostics'}).click();
  await altair.getByRole('table',{name:'Provider diagnostic events (up to 200)'}).getByText('health-check-failed').waitFor();
  const diagnostic=altair.getByRole('region',{name:'Runtime diagnostics'});
  assert.equal(await diagnostic.getByRole('button',{name:'Hide runtime diagnostics'}).getAttribute('aria-expanded'),'true');
  await diagnostic.getByLabel('Filter diagnostic codes').fill('no-match');
  await diagnostic.getByText('No diagnostic events match the filter.').waitFor();
  await diagnostic.getByRole('button',{name:'Clear diagnostic filter'}).focus();
  await page.keyboard.press('Enter');
  await diagnostic.getByRole('table').getByText('health-check-failed').waitFor();
  const lifecycle=altair.getByRole('region',{name:'Database lifecycle'});
  await lifecycle.getByRole('table',{name:'Scoped database lifecycle journal'}).waitFor();
  await lifecycle.getByLabel('Backup name').fill('fixture-backup');
  await lifecycle.getByLabel('Encryption reference (not a credential)').fill('secret:fixture/key');
  await lifecycle.getByRole('button',{name:'Prepare backup',exact:true}).click();
  const prepared=JSON.parse(await altair.getByLabel('Operation plan').inputValue());
  assert.equal(prepared.kind,'backup');assert.equal(prepared.spec.resourceId,operation.id);
  await lifecycle.getByLabel('Action',{exact:true}).selectOption('resize');
  await lifecycle.getByLabel('Operation name').fill('resize-fixture');
  await lifecycle.getByLabel('Requested storage GiB').fill('20');
  await lifecycle.getByRole('button',{name:'Prepare lifecycle operation'}).click();
  assert.equal(JSON.parse(await altair.getByLabel('Operation plan').inputValue()).spec.storageGiB,20);
  // T08: scoped real journal plus explicitly isolated local simulation.
  const scheduled=store.runtimeOperations.request(scope,'altair','fixture-editor','browser-scheduled-key-001',{kind:'scheduled-job',name:'fixture-scheduled',spec:{image:'registry.example.org/app@sha256:'+'a'.repeat(64),schedule:'0 2 * * *'}});
  store.runtimeOperations.transition(scope,'altair',scheduled.id,1,'fixture-operator','approve');
  const scheduledClaim=store.runtimeOperations.claim(scope,'altair','fixture-worker');
  assert.equal(scheduledClaim.operation.id,scheduled.id);
  const scheduleRecord=store.runtimeOperations.settle(scope,'altair',scheduled.id,scheduledClaim.token,'fixture-worker','succeeded');
  await altair.getByRole('button',{name:'Refresh operations',exact:true}).click();
  const scheduleRow=altair.getByRole('row').filter({hasText:'scheduled-job: fixture-scheduled'});
  await scheduleRow.getByRole('button',{name:'View details',exact:true}).click();
  const workload=altair.getByRole('region',{name:'Scheduled workload workspace'});
  await workload.getByText('Provider run state',{exact:true}).waitFor();
  await workload.getByRole('button',{name:'Usage and costs',exact:true}).click();
  await workload.getByText('No verified metering feed is connected. Cost is unavailable, not zero.',{exact:true}).waitFor();
  await workload.getByRole('checkbox',{name:'Enable local workload simulation'}).check();
  await workload.getByRole('button',{name:'Schedule and controls',exact:true}).click();
  await workload.getByRole('button',{name:'Simulate manual run',exact:true}).click();
  await workload.getByRole('button',{name:'Confirm simulation',exact:true}).click();
  assert.equal(await workload.getByRole('button',{name:'Simulate manual run',exact:true}).isDisabled(),true);
  await workload.getByRole('button',{name:'Run history',exact:true}).click();
  await workload.getByRole('button',{name:'fixture-run-1 — running',exact:true}).click();
  await workload.getByRole('button',{name:'Simulate complete',exact:true}).click();
  await workload.getByRole('button',{name:'Confirm simulation',exact:true}).click();
  await workload.getByText('job-completed',{exact:false}).waitFor();
  await workload.getByRole('button',{name:'Usage and costs',exact:true}).click();
  await workload.getByText('Estimated fixture total',{exact:true}).waitFor();
  await overflow('T08 scheduled workload');
  assert.equal(store.runtimeOperations.get(scope,'altair',scheduled.id).revision,scheduleRecord.revision);
  await workload.getByRole('checkbox',{name:'Enable local workload simulation'}).uncheck();
  await workload.getByText('No verified metering feed is connected. Cost is unavailable, not zero.',{exact:true}).waitFor();
  await tenant.selectOption('south');
  await tools.getByRole('button',{name:'Open Altair in workspace'}).click();
  await altair.getByText('No matching operations.',{exact:true}).waitFor();
  assert.equal(await altair.getByText('fixture-database',{exact:false}).count(),0);
  await altair.getByLabel('Service for next request').waitFor();
  assert.equal(await altair.getByRole('option',{name:'Orders service (orders)'}).count(),0);
  await tenant.selectOption('north');
  await environment.selectOption('staging');
  await tools.getByRole('button',{name:'Open Flow in workspace'}).click();
  await page.getByRole('heading',{name:'Flow — application delivery'}).waitFor();
  const flow=page.getByRole('region',{name:'Flow delivery'});
  await flow.getByLabel('Application type').selectOption('container');
  await flow.getByLabel('Resource name').fill('fixture-api');
  await flow.getByLabel('Digest-pinned image').fill('registry.example.org/app@sha256:'+'a'.repeat(64));
  await flow.getByRole('button',{name:'Prepare operation plan',exact:true}).click();
  assert.equal(JSON.parse(await flow.getByLabel('Operation plan').inputValue()).kind,'container');
  const mobile=store.runtimeOperations.request({projectId:'alpha',tenantId:'north',environment:'staging'},'flow','fixture-editor','browser-mobile-key-0001',{kind:'mobile',name:'fixture-mobile',spec:{repository:'owner/repo',commit:'a'.repeat(40),platform:'android',framework:'expo',channel:'staging',releaseKind:'ota',runtimeVersion:'1.0',signingRef:'secret:mobile/signing',rolloutPercent:25}});
  await flow.getByRole('button',{name:'Refresh operations',exact:true}).click();
  await flow.getByLabel('Find operation by ID').fill(mobile.id);
  await flow.getByRole('button',{name:'Find operation',exact:true}).click();
  const configuration=flow.getByRole('region',{name:'Mobile release configuration'});
  await configuration.getByText('25%',{exact:true}).waitFor();
  await configuration.getByText('Requested rollout is not evidence of active device distribution.',{exact:false}).waitFor();
  await page.getByRole('region',{name:'OTA rollout controls'}).getByText('OTA rollout host is not configured.').waitFor();
  await environment.selectOption('test');
  await tools.getByRole('button',{name:'Open Flow in workspace'}).click();
  store.runtimeOperations.createMobileProfile(fixtureScope,'fixture-editor',{id:'fixture-mobile',name:'Fixture mobile',repository:'owner/repo',framework:'expo'});
  const staged=store.runtimeOperations.request(fixtureScope,'flow','fixture-editor','browser-signed-ota-0001',{kind:'mobile',name:'fixture-mobile',spec:{profileId:'fixture-mobile',repository:'owner/repo',commit:'b'.repeat(40),platform:'android',framework:'expo',channel:'test',releaseKind:'ota',runtimeVersion:'1.0',signingRef:'secret:mobile/signing',rolloutPercent:25}});
  store.runtimeOperations.transition(fixtureScope,'flow',staged.id,1,'fixture-operator','approve');
  const driver=createExpoOtaDriver({...ota.publication,storage:otaStorage,secrets:{async use(_s,_p,_r,_sig,consume){return consume(Buffer.from(otaPrivateKey));}},async authorize(){return true;},async alive(x){return store.runtimeOperations.heartbeat(fixtureScope,'flow',staged.id,x.fence);},async binding(){return {assetOrigin:'https://'+otaBinding.host,keyId:'root',publicKey:otaPublicKey};},async exportBundle(){return {commit:'b'.repeat(40),platform:'android',runtimeVersion:'1.0',launchAsset:{key:'bundle',contentType:'application/javascript',data:Buffer.from('browser fixture')},assets:[]};}});
  assert.equal((await runRuntimeOperation(store.runtimeOperations,fixtureScope,'flow','fixture-ota-worker',driver)).status,'succeeded');
  await flow.getByRole('button',{name:'Refresh operations',exact:true}).click();
  await flow.getByLabel('Find operation by ID').fill(staged.id);
  await flow.getByRole('button',{name:'Find operation',exact:true}).click();
  const rollout=flow.getByRole('region',{name:'OTA rollout controls'});
  await rollout.getByText('Signed publication recorded',{exact:true}).waitFor();
  await rollout.getByLabel('Selection percentage').fill('25');
  page.once('dialog',dialog=>dialog.accept());
  await rollout.getByRole('button',{name:'Apply rollout selection'}).click();
  await rollout.getByText('25%',{exact:true}).waitFor();
  assert.equal((await ota.port.view(fixtureScope,store.runtimeOperations.get(fixtureScope,'flow',staged.id))).selection.percent,25);
  await overflow('Flow');
  await environment.selectOption('staging');
  await page.getByLabel('Find project tools').clear();
  await button('Guardian').click();
  await page.getByRole('heading', { name: 'Security evidence and remediation' }).waitFor();
  await overflow('Guardian');
  await button('Teams').click();
  await page.getByRole('heading', { name: 'Developer team administration' }).waitFor();
  await overflow('Teams');
  await button('Capability catalog').click();
  await page.getByLabel('Search catalog', { exact: true }).fill('@saplings/sdk');
  const summary = page.locator('summary').filter({ hasText: '@saplings/sdk' }).first();
  await summary.waitFor();
  await summary.focus();
  await page.keyboard.press('Enter');
  assert.equal(await summary.evaluate((el) => el.parentElement.open), true);
  await overflow('catalog');
  await button('Lock console').click();
  await unlock();
  await project.selectOption('alpha');
  assert.equal(await environment.inputValue(), 'staging');
  await project.selectOption('beta');
  assert.equal(await environment.inputValue(), 'production');
  const preferences = await page.evaluate(() =>
    Object.entries(sessionStorage).filter(([key]) => key.startsWith('saplings-console-context:')),
  );
  assert.ok(preferences.length);
  assert.ok(!JSON.stringify(preferences).includes(token));
  assert.deepEqual(errors, []);
  console.log('Console UX responsive, scope, theme and keyboard checks passed');
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  store.close();
}
