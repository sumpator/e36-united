import {test,expect} from '@playwright/test';
import {prepareE2ePage,prepareAdminE2ePage,expectNoUnexpectedClientErrors} from './fixtures.mjs';
import {merchRuntime} from '../helpers/merch-runtime.mjs';
import {bridge} from './merch-bridge.mjs';
import {createOrder} from '../../worker/domains/merch/service.js';

test('Merch returns to cart, checks delivery and recovers a lost reply only once',async({page})=>{
 const r=await merchRuntime();try{
  const errors=await prepareE2ePage(page,{authenticated:true,member:{id:'member'}});
  await bridge(page,r.env,'member');await page.setViewportSize({width:390,height:844});
  await page.addInitScript(lines=>{
   if(!localStorage.getItem('e36UnitedMerchCartV1'))localStorage.setItem('e36UnitedMerchCartV1',JSON.stringify(lines));
  },r.input.lines);
  await page.goto('/merch.html?cart=1#drop');
  await expect(page.locator('[data-cart-dialog]')).toBeVisible();
  await expect(page.locator('[data-my-orders]')).toHaveAttribute('href','member.html?section=merch');
  await expect(page).toHaveURL(/merch\.html#drop$/);
  let submissions=0;
  await page.route('**/api/merch/orders',async route=>{
   if(route.request().method()!=='POST')return route.fallback();
   submissions++;
   await createOrder(r.env,'member',route.request().postDataJSON());
   // The server committed the order but the client did not receive a valid order body.
   await route.fulfill({status:200,headers:{'Access-Control-Allow-Origin':'*'},json:{ok:false,message:'Výpadek spojení'}});
  });
  const basket=page.locator('[data-cart-dialog]');
  const fields={name:'Zkušební člen',email:'member@example.invalid',street:'Testovací 1',phone:'+420777123456',postalCode:'11000',city:'Praha'};
  async function review(){
   await basket.locator('[data-checkout-open]').click();
   await expect(basket.locator('[name=street]')).toBeHidden();
   await basket.locator('[name=shipping]').selectOption('address');
   for(const [name,value] of Object.entries(fields))await basket.locator('[name='+name+']').fill(value);
   await basket.getByRole('button',{name:'Zkontrolovat objednávku'}).click();
   await expect(basket.locator('[data-order-review]')).toContainText('Testovací 1');
   await expect(basket.locator('.merch-totals')).toContainText('1 019');
   await expect(basket.locator('.shop-documents summary')).toHaveCount(4);
  }
  await review();
  await basket.locator('[data-confirm-order]').click();await expect(basket.locator('[data-create-status]')).toContainText('Potvrď');
  await basket.locator('[data-back-contact]').click();await expect(basket.locator('[name=city]')).toHaveValue(fields.city);
  await basket.getByRole('button',{name:'Zkontrolovat objednávku'}).click();
  const confirm=async()=>{await basket.locator('[data-accept-terms]').check();await basket.locator('[data-confirm-order]').click()};
  await confirm();await expect(basket.locator('[data-create-status]')).toContainText('Košík zůstal uložený');
  await page.reload();await expect(page.locator('[data-my-orders]')).toBeVisible();
  await page.locator('.shop-header-cart').click();await review();await confirm();
  await expect(basket.locator('[data-order-id]')).toBeVisible();
  expect(submissions).toBe(1);expect(r.db.prepare('select count(*) n from merch_orders').get().n).toBe(1);
  await basket.getByRole('link',{name:'Moje objednávka'}).click();
  const detail=page.locator('[data-merch-detail]');
  await expect(detail).toContainText('UM-0000001');
  await detail.locator('[data-order-action=withdraw]').click();
  await expect(detail.locator('.merch-request')).toContainText(fields.email);
  await detail.getByRole('button',{name:'Potvrdit odstoupení'}).click();
  await expect(detail).toContainText('Odstoupení od smlouvy · čeká na tým');
  await expect(detail.locator('[data-order-action=withdraw]')).toHaveCount(0);
  await detail.locator('[data-merch-back]').click();await expect(page).not.toHaveURL(/order=/);
  await expect(page.locator('[data-merch-order]')).toHaveCount(1);expectNoUnexpectedClientErrors(errors);
 }finally{r.close()}
});

test('Merch admin links incomplete fields and runs a read-only launch check',async({page})=>{
 const r=await merchRuntime();try{
  r.db.exec("UPDATE merch_config SET data=json_set(data,'$.paused',json('true'),'$.seller.phone','','$.documents.shipping','[DOPLNIT]');UPDATE transactional_email_control SET enabled=0");
  const errors=await prepareAdminE2ePage(page,{authUid:'admin'});await bridge(page,r.env,'admin');
  await page.goto('/admin.html?section=merch');
  await page.locator('[data-merch-admin-tab=settings]').click();
  const body=page.locator('[data-merch-admin-body]');
  await expect(body.locator('[data-launch-summary]')).toContainText('Dostupných variant 10');
  await body.locator('[data-verify-transport]').click();
  await expect(body.locator('[data-transport-status]')).toContainText('vypnuté');
  await body.locator('.portal-settings-missing').getByRole('button',{name:'Telefon'}).click();
  await expect(body.locator('[name=seller-phone]')).toBeFocused();
  await body.locator('.portal-settings-missing').getByRole('button',{name:'Nedoplněný návrh obchodních dokumentů'}).click();
  await expect(body.locator('[name=doc-shipping]')).toBeFocused();
  for(const [width,theme] of [[390,'dark'],[1440,'light']]){
   await page.setViewportSize({width,height:900});
   await body.locator('[data-launch-summary]').evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
   await page.evaluate(t=>window.dispatchEvent(new StorageEvent('storage',{key:'e36UnitedAppearance',newValue:t})),theme);
   await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
   if(process.env.MERCH_SCREENSHOTS)await page.screenshot({path:process.env.MERCH_SCREENSHOTS+'/ready-'+width+'.png'});
  }
  expect(JSON.parse(r.db.prepare('select data from merch_config').get().data).paused).toBe(true);
  expect(r.db.prepare('select count(*) n from merch_orders').get().n).toBe(0);
  expectNoUnexpectedClientErrors(errors);
 }finally{r.close()}
});

test('Merch cart count spans the public site and opens from member orders',async({page})=>{
 const r=await merchRuntime();try{
  const errors=await prepareE2ePage(page,{authenticated:true,member:{id:'member'}});
  await bridge(page,r.env,'member');
  await page.addInitScript(lines=>localStorage.setItem('e36UnitedMerchCartV1',JSON.stringify(lines)),r.input.lines);
  for(const path of ['/index.html','/galerie.html','/o-nas.html','/member.html?section=merch']){
   await page.goto(path);
   await expect(page.locator('.nav-links [data-merch-count]')).toHaveText('(1)');
   const merch=page.locator('.nav-links a[href="merch.html"]');
   await expect(merch).toHaveCount(1);
   await expect(merch).toHaveAccessibleName('United Merch');
   await expect(merch).toHaveAccessibleDescription('Počet kusů v košíku: 1');
  }
  await page.locator('[data-member-cart]').click();
  await expect(page.locator('[data-cart-dialog]')).toBeVisible();
  await expect(page.locator('.shop-cart-line')).toHaveCount(1);
  expectNoUnexpectedClientErrors(errors);
 }finally{r.close()}
});
