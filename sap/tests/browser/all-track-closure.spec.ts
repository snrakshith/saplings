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
