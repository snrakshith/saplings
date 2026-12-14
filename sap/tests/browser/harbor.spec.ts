import {test,expect} from '@playwright/test';
test('Harbor administration uses the existing shell and scoped route configuration',async({page})=>{
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/identity/login',r=>r.fulfill({json:{token:'test-operator',principal:{userId:'owner',tenantId:'local',email:'owner@example.invalid',role:'owner',sessionId:'s'},expiresAt:'2099-01-01'}}));
 const project={id:'gateway',name:'Gateway',description:'',status:'active',revision:1};
 await page.route('**/api/harbor/projects',r=>r.fulfill({json:{items:[project]}}));
 await page.route('**/api/harbor/projects/gateway',r=>r.fulfill({json:{routes:[],consumers:[],keys:[],rules:[],health:[],bindings:['api'],gatewayPath:'/api/gateway/harbor/local/gateway'}}));
 await page.route('**/api/harbor/projects/gateway/route-save',r=>{expect(r.request().postDataJSON()).toMatchObject({name:'Example',path:'/example',targets:[{binding:'api',weight:1,healthCheck:true}],expectedRevision:0,auth:'api-key'});return r.fulfill({json:{id:'route',revision:1,name:'Example'}});});
 await page.goto('/harbor');await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');await page.getByLabel('Password',{exact:true}).fill('example-only-password');await page.getByRole('button',{name:'Sign in'}).click();
 await page.getByRole('button',{name:'List gateway projects'}).click();await page.getByRole('button',{name:'Gateway',exact:true}).click();await page.getByRole('button',{name:'Load gateway configuration'}).click();
 await page.getByLabel('Gateway route name').fill('Example');await page.getByLabel('api',{exact:true}).check();await page.getByRole('button',{name:'Save gateway route'}).click();await expect(page.getByText('Allowed upstream bindings: api')).toBeVisible();await expect(page.getByRole('heading',{name:'Consumers, API keys and policies'})).toBeVisible();
});
