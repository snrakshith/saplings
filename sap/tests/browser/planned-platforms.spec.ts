import {test,expect} from '@playwright/test';
test('planned native platform operations are present in the shared shell',async({page})=>{
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/identity/login',r=>r.fulfill({json:{token:'fixture-session',principal:{tenantId:'local',userId:'owner',email:'owner@example.invalid',role:'owner',sessionId:'s'},expiresAt:'2099-01-01'}}));
 await page.goto('/kingsman');await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');await page.getByLabel('Password',{exact:true}).fill('example-only-password');await page.getByRole('button',{name:'Sign in'}).click();
 await expect(page.getByRole('heading',{name:'Realm and group directory'})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Products'});await nav.getByRole('link',{name:/Pigeon/}).click();await expect(page.getByRole('heading',{name:'Notification delivery'})).toBeVisible();await nav.getByRole('link',{name:/Pulse/}).click();await expect(page.getByRole('heading',{name:'Experiments and monitoring'})).toBeVisible();await nav.getByRole('link',{name:/Kubera/}).click();await expect(page.getByRole('heading',{name:'Commerce operations'})).toBeVisible();
});


test('Pulse reports expose accessible charts, tables, immature cohorts and CSV',async({page})=>{
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/identity/login',r=>r.fulfill({json:{token:'fixture-session',principal:{tenantId:'local',userId:'owner',email:'owner@example.invalid',role:'owner',sessionId:'s'},expiresAt:'2099-01-01'}}));
 await page.route('**/api/pulse/analytics/*',r=>{const kind=new URL(r.request().url()).pathname.split('/').pop();const items=kind==='trends'?[{day:'2026-12-01',event:'page_view',count:5,users:3}]:kind==='funnel'?[{name:'checkout',users:2,conversion:50}]:[{cohort:'2026-12-01',users:3,day1:2,day7:null}];return r.fulfill({json:{days:14,asOf:'2026-12-14',items}});});
 await page.goto('/pulse');await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');await page.getByLabel('Password',{exact:true}).fill('example-only-password');await page.getByRole('button',{name:'Sign in'}).click();
 await page.getByRole('button',{name:'Run trends'}).click();await expect(page.getByRole('table',{name:'Scoped trends report'})).toBeVisible();await expect(page.getByRole('progressbar',{name:'page_view'})).toHaveAttribute('value','5');
 await page.getByRole('button',{name:'Run funnel'}).click();await expect(page.getByRole('table',{name:'Scoped funnel report'})).toBeVisible();await expect(page.getByRole('progressbar',{name:'Conversion for checkout'})).toHaveAttribute('value','50');
 await page.getByRole('button',{name:'Run retention'}).click();await expect(page.getByRole('table',{name:'Scoped retention report'})).toBeVisible();await expect(page.getByRole('cell',{name:'Not mature'})).toBeVisible();const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Download analytics CSV'}).click();expect((await pending).suggestedFilename()).toBe('pulse-retention.csv');
});
