import {test,expect} from '@playwright/test';
import {memberRuntime} from '../tests/helpers/admin-member-runtime.mjs';
import {bootstrapMember,getMember} from '../worker/domains/members.js';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from '../tests/e2e/fixtures.mjs';
for(const mock of [false,true])test('verification survives navigation and reload, simulated clock='+mock,async({page})=>{
 page.on('crash',()=>console.error('web process crashed'));
 page.on('console',message=>{if(message.text().startsWith('CHECK '))console.log(message.text())});
 await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
  const el=document.querySelector('[data-verification-controls]');
  new MutationObserver(()=>console.log('CHECK '+JSON.stringify({hidden:el.hidden,status:document.querySelector('[data-verification-status]').textContent}))).observe(el,{attributes:true});
 }));
 const obs=await prepareE2ePage(page,{authenticated:true,member:{id:'n',email:'verification@example.invalid',emailVerified:false},verificationHarness:true});
 const sentAt=Date.now();if(mock)await page.clock.setFixedTime(new Date(sentAt));
 let verified=false;const runtime=memberRuntime();runtime.db.exec("UPDATE members SET email_verified=0 WHERE id='n'");
 const auth=()=>({uid:'n',email:'verification@example.invalid',emailVerified:verified,issuedAt:verified?200:100});
 for(const path of ['bootstrap','me'])await page.route('https://api.e36united.cz/api/'+path,async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  const response=path==='bootstrap'?await bootstrapMember(new Request('https://test.invalid',{method:'POST',body:route.request().postData()}),runtime.env,auth(),'https://e36united.cz'):await getMember(runtime.env,auth(),'https://e36united.cz');
  await route.fulfill({status:response.status,headers:{'Access-Control-Allow-Origin':'*','Content-Type':'application/json'},body:await response.text()});
 });
 try{
 await page.goto('/member.html?section=account');
 const send=page.locator('[data-verification-send]'),status=page.locator('[data-verification-status]');
 await expect(send).toBeVisible();await send.click();await expect(status).toContainText('Žádost o odeslání byla přijata');
 await expect(send).toBeDisabled();await expect(send).toContainText('Poslat znovu za');expect(await page.evaluate(()=>window.__verificationSends)).toBe(1);
 await page.reload();await expect(send).toBeDisabled();await expect(send).toContainText('Poslat znovu za');expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
 await page.locator('[data-verification-refresh]').click();await expect(status).toContainText('zatím není ověřená');
 if(mock){
  await page.clock.setFixedTime(new Date(sentAt+59000));
  await expect(send).toHaveText('Poslat znovu za 1 s');await expect(send).toBeDisabled();
  await page.clock.setFixedTime(new Date(sentAt+61000));
 }
 else {
   await page.evaluate(()=>localStorage.setItem('e36VerificationAttempt:n',String(Date.now()-61000)));
   await page.reload();
   await expect(page.locator('[data-account-verification]')).toHaveText('NEOVĚŘENÝ');
 }await expect(send).toBeEnabled();
 await send.click();await expect(send).toBeDisabled();expect(await page.evaluate(()=>window.__verificationSends)).toBe(1);
 verified=true;await page.evaluate(()=>window.__emailVerified=true);
 await page.locator('[data-verification-refresh]').click();await expect(status).toHaveText('E-mail je ověřený.');
 await expect(page.locator('[data-account-verification]')).toHaveText('OVĚŘENÝ');await expect(send).toBeHidden();
 await expect(page.locator('[data-verification-controls]')).toHaveAttribute('hidden','');
 console.log('CHECK verified and controls hidden');
 expect(runtime.db.prepare("SELECT email_verified FROM members WHERE id='n'").get().email_verified).toBe(1);
 await page.reload();await expect(page.locator('[data-account-verification]')).toHaveText('OVĚŘENÝ');
 await expect(send).toBeHidden();
 const close=page.getByRole('button',{name:'Zavřít úvod',exact:true});if(await close.isVisible())await close.click();
 if(page.viewportSize().width<=1050)await page.locator('.member-bottom-nav [data-mobile-section=overview]').tap();
 else await page.locator('.member-sidebar [data-member-section=overview]').click();
 await expect(page.locator('[data-member-panel=overview]')).toBeVisible();
 await expect(page.locator('[data-auth-view]')).toBeHidden();
 expectNoUnexpectedClientErrors(obs);
 console.log('CHECK database, reload and navigation passed');
 }finally{runtime.db.close()}
});
