import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const base=process.env.SIZA_TEST_BASE_URL;
if(!base)throw Error('Set SIZA_TEST_BASE_URL to a dedicated test deployment');
const url=new URL(base);if(!['http:','https:'].includes(url.protocol))throw Error('Invalid test URL');
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const failures=[];page.on('pageerror',e=>failures.push(e.name));
 await page.goto(base+'/workspace/integrations');
 await page.getByRole('heading',{name:'Business integrations'}).waitFor();
 await page.getByRole('combobox',{name:'Operation'}).selectOption('2');
 await page.getByLabel('opportunityId',{exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Execute handoff / preview'}).isDisabled(),true);
 const denied=await page.request.get(base+'/business-suite/api/integrations/receipts');
 assert.ok([401,403].includes(denied.status()));
 for(const route of ['/forma','/lms/courses','/content-studio','/business-suite']){
  const result=await page.goto(base+route);assert.ok(result?.ok(),route);
  await page.locator('#root').waitFor();await page.getByLabel('Workspace token',{exact:true}).waitFor();
 }
 if(process.env.SIZA_TEST_ADMIN_TOKEN){
  await page.goto(base+'/workspace/integrations');
  await page.evaluate(token=>sessionStorage.setItem('sapling_token',token),process.env.SIZA_TEST_ADMIN_TOKEN);
  await page.reload();await page.getByRole('heading',{name:'Business integrations'}).waitFor();
  const response=await page.request.get(base+'/business-suite/api/integrations/receipts',{headers:{Authorization:'Bearer '+process.env.SIZA_TEST_ADMIN_TOKEN}});
  assert.equal(response.status(),200);
 }
 assert.deepEqual(failures,[]);
 console.log('Browser smoke checks passed (read-only; no production mutations)');
}finally{await browser.close();}
