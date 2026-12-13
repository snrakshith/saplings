import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.SIZA_TEST_BASE_URL;
if(!base)throw Error('Set SIZA_TEST_BASE_URL to a dedicated test deployment');
const url=new URL(base);if(!['http:','https:'].includes(url.protocol))throw Error('Invalid test URL');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const failures=[];page.on('pageerror',e=>failures.push(e.name));
 await page.goto(base+'/workspace/integrations');
 await page.getByRole('heading',{name:'Business integrations'}).waitFor();
 await page.getByRole('combobox',{name:'Operation'}).selectOption('2');
 await page.getByLabel('opportunityId',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Execute handoff / preview'}).isDisabled(),true);
 const denied=await page.request.get(base+'/business-suite/api/integrations/receipts');
 assert.ok([401,403].includes(denied.status()));
 for(const route of ['/config','/dcs','/cms','/forma','/lms/courses','/task-master/tasks','/task-master/calendar','/task-master/dashboard','/vaulta/login','/content-studio','/web-builder','/business-suite','/business-suite/DealOS/CRM/contacts','/business-suite/support-portal','/business-suite/governance/consent/banners','/workspace/members','/workspace/recovery']){
  const result=await page.goto(base+route);assert.ok(result?.ok(),route);
  await page.locator('#root').waitFor();await page.getByLabel('Workspace token',{exact:true}).waitFor();
  assert.equal(await page.locator('#siza-shell').count(),1,route);assert.equal(await page.locator('#siza-header').count(),1,route);assert.equal(await page.getByRole('navigation',{name:'Siza domains'}).count(),1,route);
 }
 // Feature navigation is rendered inside the same sidebar and retains router basenames.
 await page.goto(base+'/task-master/tasks');
 const taskNav=page.getByRole('group',{name:'Task Master navigation'});
 await taskNav.getByRole('link',{name:/Calendar/}).click();await page.waitForURL('**/task-master/calendar');
 assert.equal(await page.locator('.app-sidebar').count(),0);
 await page.goto(base+'/lms/courses');
 const learningNav=page.getByRole('group',{name:'Learning navigation'});
 await learningNav.getByRole('link',{name:'Dashboard',exact:true}).click();await page.waitForURL(/\/lms\/?$/);
 await page.setViewportSize({width:390,height:844});
 await page.goto(base+'/task-master/tasks');
 const menu=page.getByRole('button',{name:'Menu',exact:true});await menu.click();
 assert.equal(await menu.getAttribute('aria-expanded'),'true');
 await page.getByRole('group',{name:'Task Master navigation'}).getByRole('link',{name:/Calendar/}).click();await page.waitForURL('**/task-master/calendar');
 assert.equal(await menu.getAttribute('aria-expanded'),'false');
 await page.setViewportSize({width:1440,height:900});
 // A deliberately nonexistent form must render its existing error view without the admin shell.
 for(const route of ['/f/000000000000000000000000','/forma/f/000000000000000000000000']){
  const result=await page.goto(base+route);assert.ok(result?.ok(),route);
  await page.getByRole('heading',{name:/^(Error|Form not found)$/}).waitFor();
  assert.equal(await page.getByRole('navigation',{name:'Siza domains'}).count(),0,route);
 }
 if(process.env.SIZA_TEST_ADMIN_TOKEN){
  await page.goto(base+'/workspace/integrations');
  await page.evaluate(token=>sessionStorage.setItem('sapling_token',token),process.env.SIZA_TEST_ADMIN_TOKEN);
  await page.reload();await page.getByRole('heading',{name:'Business integrations'}).waitFor();
  const response=await page.request.get(base+'/business-suite/api/integrations/receipts',{headers:{Authorization:'Bearer '+process.env.SIZA_TEST_ADMIN_TOKEN}});
  assert.equal(response.status(),200);
  await page.goto(base+'/content-studio');await page.getByRole('group',{name:'Content Studio navigation'}).getByRole('button',{name:'Models',exact:true}).click();await page.getByRole('heading',{name:'Models',exact:true}).waitFor();
  await page.goto(base+'/business-suite');await page.getByRole('group',{name:'Business Suite navigation'}).waitFor();assert.equal(await page.locator('.shell > .sidebar').count(),0);
 }
 assert.deepEqual(failures,[]);
 console.log('Browser smoke checks passed (read-only; no production mutations)');
}finally{await browser.close();}
