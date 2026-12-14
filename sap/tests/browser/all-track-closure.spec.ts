import {test,expect} from '@playwright/test';
test('all product routes expose keyboard navigation and named headings on mobile',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 for(const [path,name] of [['siza','Siza'],['podium','Podium'],['harbor','Harbor'],['kingsman','Kingsman'],['pigeon','Pigeon'],['pulse','Pulse'],['kubera','Kubera']]){
  await page.goto('/'+path);
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  await expect(page.getByRole('navigation',{name:'Products'})).toBeVisible();
  await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'Skip to content'})).toBeFocused();
 }
});

test('seven authenticated product screens retain a named main heading and visible sign out at desktop and mobile',async({page})=>{
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 await page.route('**/api/identity/login',r=>r.fulfill({json:{token:'fixture-session',principal:{tenantId:'local',userId:'owner',email:'owner@example.invalid',role:'owner',sessionId:'s'},expiresAt:'2099-01-01'}}));
 await page.route('**/api/identity/logout',r=>r.fulfill({status:204}));
 await page.goto('/siza');await page.getByLabel('Email',{exact:true}).fill('owner@example.invalid');await page.getByLabel('Password',{exact:true}).fill('example-only-password');await page.getByRole('button',{name:'Sign in'}).click();
 const nav=page.getByRole('navigation',{name:'Products'});
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:844});
  for(const name of ['Siza','Podium','Harbor','Kingsman','Pigeon','Pulse','Kubera']){
   await nav.getByRole('link',{name:new RegExp(name)}).click();
   await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
   await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
   await expect(page.getByRole('main')).toHaveCount(1);
  }
 }
 await page.getByRole('button',{name:'Sign out'}).click();await expect(page.getByRole('button',{name:'Sign in'})).toBeVisible();
});

test('all seven product sign-in forms have usable keyboard order, named controls and mobile reflow',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 await page.route('**/api/identity/oidc/status',r=>r.fulfill({json:{enabled:false}}));
 for(const name of ['siza','podium','harbor','kingsman','pigeon','pulse','kubera']){
  await page.goto('/'+name);
  const main=page.getByRole('main');await expect(main).toHaveCount(1);
  await expect(page.getByLabel('Email',{exact:true})).toBeVisible();await expect(page.getByLabel('Password',{exact:true})).toBeVisible();
  const submit=page.getByRole('button',{name:'Sign in'});await expect(submit).toBeVisible();
  await page.getByLabel('Email',{exact:true}).focus();await page.keyboard.press('Tab');await expect(page.getByLabel('Password',{exact:true})).toBeFocused();
  const horizontal=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);expect(horizontal).toBeLessThanOrEqual(1);
 }
});
