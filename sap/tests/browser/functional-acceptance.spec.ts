import {test,expect} from '@playwright/test';
import type {Page} from '@playwright/test';
async function signIn(page:Page,path:string){
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/identity/login',r=>r.fulfill({json:{token:'fixture-session',principal:{tenantId:'local',userId:'owner',email:'owner@example.invalid',role:'owner',sessionId:'s'},expiresAt:'2099-01-01'}}));
 await page.goto(path);await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');await page.getByLabel('Password',{exact:true}).fill('example-only-password');await page.getByRole('button',{name:'Sign in'}).click();await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
}
test('Kingsman realm creation and nested directory use exact scoped endpoints',async({page})=>{
 await page.route('**/api/kingsman/realms',async r=>{expect(r.request().method()).toBe('POST');expect(r.request().postDataJSON()).toMatchObject({name:'Engineering',expectedRevision:0});await r.fulfill({json:{id:'realm-one',name:'Engineering',revision:1}});});
 let directoryReads=0;await page.route('**/api/kingsman/realms/realm-one',async r=>{directoryReads++;expect(r.request().method()).toBe('GET');await r.fulfill({json:{users:[],groups:[]}});});
 await signIn(page,'/kingsman');
 const panel=page.getByRole('region',{name:'Realm and group directory'});
 await panel.getByLabel('Realm and group directory action').selectOption({label:'Save realm'});
 await panel.getByRole('button',{name:'Run Save realm'}).click();await expect(panel.locator('pre')).toContainText('realm-one');
 await panel.getByLabel('Realm and group directory action').selectOption({label:'Load realm directory'});
 await panel.getByLabel('Realm and group directory endpoint').fill('/kingsman/realms/realm-one/group');
 await panel.getByRole('button',{name:'Run Load realm directory'}).click();await expect(panel.getByRole('alert')).toContainText('endpoint must match');
 await panel.getByLabel('Realm and group directory endpoint').fill('/kingsman/realms/realm-one');await panel.getByRole('button',{name:'Run Load realm directory'}).click();await expect(panel.locator('pre')).toContainText('groups');expect(directoryReads).toBe(1);
});
test('Pigeon notification receipt is scoped and simulation never claims provider verification',async({page})=>{
 await page.route('**/api/pigeon/delivery/receipts/receipt-one',async r=>{expect(r.request().headers().authorization).toBe('Bearer fixture-session');await r.fulfill({json:{id:'receipt-one',verified:true,providerVerified:false,mode:'mock'}});});
 await signIn(page,'/pigeon');const panel=page.getByRole('region',{name:'Notification delivery'});
 await panel.getByLabel('Notification delivery endpoint').fill('/pigeon/delivery/receipts/receipt-one');
 await panel.getByRole('button',{name:'Run Verify mock delivery receipt'}).click();
 await expect(panel.locator('pre')).toContainText('"providerVerified": false');await expect(panel.locator('pre')).toContainText('"verified": true');
});
test('Kubera settlement and reconciliation preserve explicit simulation and integer ledger amount',async({page})=>{
 await page.route('**/api/kubera/commerce/settle',async r=>{expect(r.request().postDataJSON()).toEqual({orderId:'order-one'});await r.fulfill({json:{orderId:'order-one',mode:'mock',amountMinor:1250}});});
 await page.route('**/api/kubera/commerce/reconcile',r=>r.fulfill({json:{balanced:true}}));
 await signIn(page,'/kubera');const panel=page.getByRole('region',{name:'Commerce operations'});
 await panel.getByLabel('Commerce operations action').selectOption({label:'Simulate settlement'});await panel.getByLabel('Commerce operations configuration').fill('{"orderId":"order-one"}');
 await panel.getByRole('button',{name:'Run Simulate settlement'}).click();await expect(panel.locator('pre')).toContainText('1250');await expect(panel.locator('pre')).toContainText('"mode": "mock"');
 await panel.getByLabel('Commerce operations action').selectOption({label:'Reconcile ledger'});await panel.getByRole('button',{name:'Run Reconcile ledger'}).click();await expect(panel.locator('pre')).toContainText('"balanced": true');
});
test('Podium review digest is returned and used in the exact role update request',async({page})=>{
 const digest='a'.repeat(64),patch={teamId:'engineering',id:'reviewer',name:'Reviewer',rules:{allow:['read'],deny:[]},expectedRevision:2};
 await page.route('**/api/podium/governance/demo/development/team-role-preview',async r=>{expect(r.request().postDataJSON()).toEqual(patch);await r.fulfill({json:{affected:['member-one'],before:{allow:[],deny:[]},after:patch.rules,digest,revision:2}});});
 await page.route('**/api/podium/governance/demo/development/team-role',async r=>{expect(r.request().postDataJSON()).toEqual({...patch,reviewDigest:digest});await r.fulfill({json:{id:'reviewer',revision:3,status:'active'}});});
 await signIn(page,'/podium');const panel=page.getByRole('region',{name:'Project governance and evidence'});
 await panel.getByLabel('Governance project').fill('demo');await panel.getByLabel('Governance action').selectOption('team-role-preview');await panel.getByLabel('Governance request').fill(JSON.stringify(patch));
 await panel.getByRole('button',{name:'Run governance action'}).click();await expect(panel.locator('pre')).toContainText(digest);
 await panel.getByLabel('Governance action').selectOption('team-role');await panel.getByLabel('Governance request').fill(JSON.stringify({...patch,reviewDigest:digest}));
 await panel.getByRole('button',{name:'Run governance action'}).click();await expect(panel.locator('pre')).toContainText('"revision": 3');
});
test('Siza direct support attachment upload uses named file chooser and immutable byte payload',async({page})=>{
 const ticket={id:'ticket-one',name:'Support issue',resource:'tickets',ownerId:'owner',state:'open',revision:1,data:{customerId:'customer-one',priority:'normal',description:'Issue'}};
 const attachments:unknown[]=[];
 await page.route('**/api/siza/business/catalog',r=>r.fulfill({json:{items:[{id:'tickets',capability:'CareOS',application:'Support',fields:'customerId:ref,priority:text,description:text',writable:true}]}}));
 await page.route('**/api/siza/business/tickets?*',r=>r.fulfill({json:{items:[ticket]}}));
 await page.route('**/api/siza/support/tickets/ticket-one',r=>r.fulfill({json:{queueId:null,ownerId:'owner',sla:{pausedAt:null,responseDueAt:'2099-01-01',resolutionDueAt:'2099-01-01',responseOverdue:false,resolutionOverdue:false},mergedInto:null,mergedSources:[],attachments,rating:null,messages:[]}}));
 await page.route('**/api/siza/support/tickets/ticket-one/attachments/upload',async r=>{expect(r.request().postDataJSON()).toEqual({filename:'note.txt',mime:'text/plain',contentBase64:'aGVsbG8=',internal:true});const row={fileId:'file-one',name:'note.txt',size:5,internal:true,digest:'a'.repeat(64)};attachments.push(row);await r.fulfill({status:201,json:row});});
 await signIn(page,'/siza');await page.getByRole('button',{name:'Business Suite',exact:true}).click();await page.getByRole('button',{name:'Load available applications'}).click();await page.getByRole('button',{name:'List records',exact:true}).click();
 const actions=page.getByRole('region',{name:'Support actions for Support issue'});
 await actions.getByRole('button',{name:'Support details and SLA'}).click();await actions.getByLabel('Internal attachment').check();
 await actions.getByLabel('Upload support attachment').setInputFiles({name:'note.txt',mimeType:'text/plain',buffer:Buffer.from('hello')});
 await actions.getByRole('button',{name:'Upload validated attachment'}).click();await expect(actions.getByText('note.txt (5 bytes) — internal')).toBeVisible();
});
