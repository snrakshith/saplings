import {test,expect} from '@playwright/test';
test('planned native platform operations are present in the shared shell',async({page})=>{
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/identity/login',r=>r.fulfill({json:{token:'fixture-session',principal:{tenantId:'local',userId:'owner',email:'owner@example.invalid',role:'owner',sessionId:'s'},expiresAt:'2099-01-01'}}));
 await page.goto('/kingsman');await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');await page.getByLabel('Password',{exact:true}).fill('example-only-password');await page.getByRole('button',{name:'Sign in'}).click();
 await expect(page.getByRole('heading',{name:'Realm and group directory'})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Products'});await nav.getByRole('link',{name:/Pigeon/}).click();await expect(page.getByRole('heading',{name:'Notification delivery'})).toBeVisible();await nav.getByRole('link',{name:/Pulse/}).click();await expect(page.getByRole('heading',{name:'Experiments and monitoring'})).toBeVisible();await nav.getByRole('link',{name:/Kubera/}).click();await expect(page.getByRole('heading',{name:'Commerce operations'})).toBeVisible();
});
