import {waitForScreenshotContent} from './screenshot-readiness.mjs';
import {commandFixture} from './command-fixture.mjs';
import {test,expect} from '@playwright/test';
import {memberRuntime} from '../helpers/admin-member-runtime.mjs';
import {bootstrapMember,getMember} from '../../worker/domains/members.js';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from './fixtures.mjs';

for(const theme of ['light','dark'])for(const width of [390,1440])test(`audit gallery keyboard and doubled text ${width} ${theme}`,async({page},info)=>{
 const obs=await prepareE2ePage(page);
 await page.setViewportSize({width,height:844});await page.goto('/galerie.html');
 await page.locator('[data-appearance-select]').selectOption(theme);
 const photo=page.locator('#official-photos figure[data-lightbox]').first();
 await photo.focus();await page.keyboard.press('Enter');
 await expect(page.locator('.lightbox')).toHaveClass(/open/);await expect(page.locator('.lightbox-close')).toBeFocused();
 await page.keyboard.press('Shift+Tab');await expect(page.locator('.lightbox-next')).toBeFocused();
 await page.keyboard.press('ArrowRight');await expect(page.locator('[data-lightbox-counter]')).toContainText('02');
 await page.keyboard.press('Escape');await expect(photo).toBeFocused();
 await page.evaluate(()=>{const items=[...document.querySelectorAll('body *')].map(e=>[e,parseFloat(getComputedStyle(e).fontSize)]);for(const [e,size] of items)e.style.fontSize=size*2+'px'});
 const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+1&&getComputedStyle(e).position!=='fixed'}).map(e=>({tag:e.tagName,class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})).slice(0,20)}));
 await info.attach('doubled-font-geometry',{body:JSON.stringify(geometry),contentType:'application/json'});
 await photo.scrollIntoViewIfNeeded();await waitForScreenshotContent(page,{label:'gallery-200-percent'});
 await page.screenshot({path:info.outputPath('gallery-200-percent.png')});
 const tabs=await page.locator('.gallery-media-nav a').evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right}}));
 for(let i=1;i<tabs.length;i++)expect(tabs[i].left).toBeGreaterThanOrEqual(tabs[i-1].right);
 const headerOverflow=await page.locator('.site-header .nav').evaluate(e=>e.scrollWidth-e.clientWidth);
 expect(headerOverflow).toBeLessThanOrEqual(1);
 const channel=page.locator('.youtube-channel-link');
 await expect(channel).toBeVisible();
 const channelBounds=await channel.evaluate(e=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return {left:r.left,right:r.right,parentLeft:p.left,parentRight:p.right,overflow:e.scrollWidth-e.clientWidth}});
 expect(channelBounds.left).toBeGreaterThanOrEqual(channelBounds.parentLeft-1);
 expect(channelBounds.right).toBeLessThanOrEqual(channelBounds.parentRight+1);
 expect(channelBounds.overflow).toBeLessThanOrEqual(1);
 await channel.scrollIntoViewIfNeeded();
 await page.screenshot({path:info.outputPath('gallery-video-link-200-percent.png')});
 expect(geometry.scroll).toBeLessThanOrEqual(width+1);expectNoUnexpectedClientErrors(obs);
});

test('audit keyboard pauses program rotation',async({page})=>{
 const obs=await prepareE2ePage(page);await page.clock.install();await page.goto('/index.html');
 const friday=page.locator('[data-day=friday]'),saturday=page.locator('[data-day=saturday]');
 await friday.focus();await page.clock.fastForward(14000);await expect(friday).toHaveAttribute('aria-selected','true');
 await page.keyboard.press('ArrowRight');await expect(saturday).toBeFocused();await expect(saturday).toHaveAttribute('aria-selected','true');
 await page.clock.fastForward(14000);await expect(saturday).toHaveAttribute('aria-selected','true');
 expectNoUnexpectedClientErrors(obs);
});

test('audit member resends verification with cooldown and refreshes verified profile',async({page})=>{
 const obs=await prepareE2ePage(page,{authenticated:true,member:{id:'n',email:'verification@example.invalid',emailVerified:false},verificationHarness:true});
 // Only the persisted resend deadline needs a simulated date. Keep the
 // browser's timers, background checks and rendering on their normal clock.
 const start=Date.now();
 await page.clock.setFixedTime(start);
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
 await page.clock.setFixedTime(start+61000);await expect(send).toBeEnabled();
 await send.click();await expect(status).toContainText('Žádost o odeslání byla přijata');
 await expect(send).toBeDisabled();expect(await page.evaluate(()=>window.__verificationSends)).toBe(1);
 expect(runtime.db.prepare("SELECT email_verified FROM members WHERE id='n'").get().email_verified).toBe(0);
 verified=true;await page.evaluate(()=>window.__emailVerified=true);
 await page.locator('[data-verification-refresh]').click();await expect(status).toHaveText('E-mail je ověřený.');
 await expect(page.locator('[data-account-verification]')).toHaveText('OVĚŘENÝ');await expect(send).toBeHidden();
 expect(runtime.db.prepare("SELECT email_verified FROM members WHERE id='n'").get().email_verified).toBe(1);
 await page.reload();await expect(page.locator('[data-account-verification]')).toHaveText('OVĚŘENÝ');
 expectNoUnexpectedClientErrors(obs);
 }finally{runtime.db.close()}
});

async function contrastSamples(page,selector){
 return page.locator(selector).evaluateAll(elements=>{
  const rgb=s=>(s.match(/[\d.]+/g)||[]).map(Number),mix=(top,bottom)=>top.slice(0,3).map((v,i)=>v*(top[3]??1)+bottom[i]*(1-(top[3]??1)));
  const light=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
  return elements.filter(e=>e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&e.childElementCount===0&&e.textContent.trim()).map(e=>{
   const style=getComputedStyle(e),chain=[];for(let p=e;p;p=p.parentElement)chain.push(p);
   let background=[255,255,255];for(const p of chain.reverse())background=mix(rgb(getComputedStyle(p).backgroundColor),background);
   const ink=mix(rgb(style.color),background),a=light(ink),b=light(background);
   return {text:e.textContent.trim().slice(0,60),class:e.className,font:parseFloat(style.fontSize),color:style.color,background,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
  });
 });
}
for(const theme of ['light','dark'])test('audit small text contrast '+theme,async({page},info)=>{
 await page.addInitScript(theme=>{if(window===window.top)localStorage.setItem('e36UnitedAppearance',theme)},theme);
 const obs=await prepareE2ePage(page);await page.setViewportSize({width:390,height:844});await page.goto('/index.html');
 await page.locator('.route-note').scrollIntoViewIfNeeded();await expect(page.locator('.info-expanders')).toHaveClass(/is-visible/);
 await expect.poll(async()=>(await contrastSamples(page,'.route-note,.route-result small,.info-contact small')).length).toBeGreaterThan(0);
 const samples=await contrastSamples(page,'.route-note,.route-result small,.info-contact small');
 await page.screenshot({path:info.outputPath('public-contrast.png')});
 await info.attach('public-contrast',{body:JSON.stringify(samples,null,2),contentType:'application/json'});
 expect(samples.length).toBeGreaterThan(0);for(const s of samples){expect.soft(s.ratio,JSON.stringify(s)).toBeGreaterThanOrEqual(4.5);expect.soft(s.font,s.text).toBeGreaterThanOrEqual(12)}
 expectNoUnexpectedClientErrors(obs);
});

for(const theme of ['light','dark'])test('audit member detail small text contrast '+theme,async({page},info)=>{
 await page.addInitScript(theme=>{if(window===window.top)localStorage.setItem('e36UnitedAppearance',theme)},theme);
 const c=await commandFixture(page);try{
 await page.goto('/admin.html?section=members&event=e&member=m');await expect(page.locator('[data-member-overview]')).toBeVisible();
 const samples=await contrastSamples(page,'[data-member-dialog] small,[data-member-dialog] dt,[data-member-dialog] span,[data-member-dialog] p,[data-member-dialog] button,[data-member-dialog] a');
 await expect.poll(()=>page.locator('[data-member-hero-image]').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:info.outputPath('admin-contrast.png')});
 await info.attach('admin-contrast',{body:JSON.stringify(samples,null,2),contentType:'application/json'});
 expect(samples.length).toBeGreaterThan(0);for(const s of samples)expect.soft(s.ratio,JSON.stringify(s)).toBeGreaterThanOrEqual(4.5);
 expect(c.observations.pageErrors).toEqual([]);expect(c.observations.consoleErrors).toEqual([]);
 }finally{c.r.db.close()}
});

test('returning from email verification syncs a fresh token without saving or overwriting profile edits',async({page})=>{
 const obs=await prepareE2ePage(page,{authenticated:true,member:{id:'n',email:'verification@example.invalid',emailVerified:false},verificationHarness:true});
 let verified=false,profileWrites=0;const reads=[];
 page.on('request',req=>{if(req.url().endsWith('/api/bootstrap')&&req.method()==='POST')profileWrites++});
 await page.route('https://api.e36united.cz/api/me',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  reads.push(route.request().headers().authorization);
  return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{profileExists:true,member:{id:'n',email:'verification@example.invalid',emailVerified:verified,name:'Eva'}}});
 });
 await page.goto('/member.html?section=account');
 const check=page.locator('[data-verification-refresh]'),nickname=page.locator('[data-account-form] [name=nickname]');
 await expect(check).toBeEnabled();
 await nickname.fill('Rozepsaná přezdívka');
 await page.locator('[name=subscribed]').check();
 await expect(page.locator('[data-account-newsletter-status]')).toContainText('po ověření e-mailu');
 await page.evaluate(()=>{window.__emailVerified=true;window.dispatchEvent(new Event('focus'))});
 await expect(page.locator('[data-verification-status]')).toContainText('zatím ověření nepotvrdil');
 await expect(page.locator('[data-account-verification]')).toHaveText('NEOVĚŘENÝ');
 verified=true;
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(page.locator('[data-account-verification]')).toHaveText('OVĚŘENÝ');
 await expect(check).toBeHidden();
 await expect(nickname).toHaveValue('Rozepsaná přezdívka');
 await expect(page.locator('[name=subscribed]')).toBeChecked();
 expect(profileWrites).toBe(0);
 expect(reads.slice(-2)).toEqual(['Bearer e2e-refreshed-token','Bearer e2e-refreshed-token']);
 expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
 expectNoUnexpectedClientErrors(obs);
});

async function openPendingAccount(page) {
 const member={id:'n',email:'verification@example.invalid',emailVerified:false};
 const obs=await prepareE2ePage(page,{authenticated:true,member,verificationHarness:true});
 let verified=false;
 await page.route('https://api.e36united.cz/api/me',async route=>{
  if(route.request().method()!=='GET')return route.fallback();
  const fresh=route.request().headers().authorization==='Bearer e2e-refreshed-token';
  return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{profileExists:true,member:{...member,emailVerified:verified&&fresh}}});
 });
 await page.clock.install();
 await page.goto('/member.html?section=account&mode=login');
 const check=page.locator('[data-verification-refresh]'),badge=page.locator('[data-account-verification]');
 await expect(check).toBeVisible();
 await expect(check).toBeEnabled();
 await expect(badge).toHaveText('NEOVĚŘENÝ');
 return {obs,check,badge,confirm:async()=>{verified=true;await page.evaluate(()=>window.__emailVerified=true)}};
}

test('verification on another device updates an open account without a focus event or another mail',async({page})=>{
 const {obs,badge,confirm}=await openPendingAccount(page);
 const nick=page.locator('[data-account-form] [name=nickname]');
 await nick.fill('Rozpracováno');
 await confirm();
 await page.clock.fastForward(10000);
 await expect(badge).toHaveText('OVĚŘENÝ');
 await expect(nick).toHaveValue('Rozpracováno');
 const count=await page.evaluate(()=>window.__verificationChecks);
 await page.clock.fastForward(60000);
 expect(await page.evaluate(()=>window.__verificationChecks)).toBe(count);
 expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
 expectNoUnexpectedClientErrors(obs);
});

test('verification return during an older lookup is checked again after the stale reply',async({page})=>{
 const {obs,check,badge,confirm}=await openPendingAccount(page);
 await page.evaluate(()=>{window.__verificationGate=new Promise(done=>window.__releaseLookup=done)});
 await check.click();
 await expect(check).toBeDisabled();
 await confirm();
 await page.evaluate(()=>{
  window.dispatchEvent(new Event('focus'));
  document.dispatchEvent(new Event('visibilitychange'));
  window.__releaseLookup();
 });
 await expect(badge).toHaveText('OVĚŘENÝ');
 expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
 expectNoUnexpectedClientErrors(obs);
});

test('verification resend first checks whether the address was already confirmed',async({page})=>{
 const {obs,badge,confirm}=await openPendingAccount(page);
 await confirm();
 await page.locator('[data-verification-send]').click();
 await expect(badge).toHaveText('OVĚŘENÝ');
 expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
 expectNoUnexpectedClientErrors(obs);
});

test('verification never accepts another account or email, even after a confirmed Firebase lookup',async({page})=>{
 const {obs,check,badge,confirm}=await openPendingAccount(page);
 await confirm();
 for(const wrong of [{id:'different',email:'verification@example.invalid'},{id:'n',email:'another@example.invalid'}]){
  await page.route('https://api.e36united.cz/api/me',route=>route.request().method()==='GET'
   ?route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{member:{...wrong,emailVerified:true}}})
   :route.fallback());
  await check.click();
  await expect(check).toBeEnabled();
  await expect(page.locator('[data-verification-status]')).toContainText('zatím ověření nepotvrdil');
  await expect(badge).toHaveText('NEOVĚŘENÝ');
  await expect(page.locator('[data-account-email]')).toHaveValue('verification@example.invalid');
 }
 expectNoUnexpectedClientErrors(obs);
});

test('verification lookup that finishes after sign-out cannot update the previous profile',async({page})=>{
 const {obs,check,confirm}=await openPendingAccount(page);
 await confirm();
 await page.evaluate(()=>{window.__verificationGate=new Promise(done=>window.__releaseLookup=done)});
 await check.click();
 await expect(check).toBeDisabled();
 const before=obs.requests.filter(request=>request==='GET /api/me').length;
 await page.locator('.account-logout').click();
 await expect(page.locator('[data-auth-view]')).toBeVisible();
 await page.evaluate(async()=>{window.__releaseLookup();await window.__verificationGate});
 await page.clock.fastForward(60000);
 expect(obs.requests.filter(request=>request==='GET /api/me')).toHaveLength(before);
 expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
 expectNoUnexpectedClientErrors(obs);
});

test('verification survives an older profile save completing after confirmation',async({page})=>{
 const {obs,check,badge,confirm}=await openPendingAccount(page);
 const started=Promise.withResolvers(),release=Promise.withResolvers();
 await page.route('https://api.e36united.cz/api/bootstrap',async route=>{
  if(route.request().method()==='OPTIONS')return route.fallback();
  started.resolve();await release.promise;
  return route.fallback();
 });
 try{
  const form=page.locator('[data-account-form]');
  await form.locator('[name=name]').fill('Eva Test');
  await form.locator('[type=submit]').click();
  await started.promise;
  await confirm();await check.click();
  await expect(badge).toHaveText('OVĚŘENÝ');
  release.resolve();
  await expect(form.locator('[data-account-save-status]')).toHaveText('Profil byl uložen.');
  await expect(badge).toHaveText('OVĚŘENÝ');
  expect(obs.profileWrites).toHaveLength(1);
  expect(await page.evaluate(()=>window.__verificationSends||0)).toBe(0);
  expectNoUnexpectedClientErrors(obs);
 }finally{release.resolve()}
});

for(const width of [390,1440])for(const theme of ['light','dark']){
 test('restricted member retains draft and unlocks after confirmation '+width+' '+theme,async({page},info)=>{
  const member={id:'driver',email:'verification@example.invalid',emailVerified:false};
  const obs=await prepareE2ePage(page,{authenticated:true,member,registrationOpen:true,verificationHarness:true});
  await page.addInitScript(value=>localStorage.setItem('e36UnitedAppearance',value),theme);
  await page.setViewportSize({width,height:880});
  await page.goto('/member.html?section=reservation');
  await expect(page.locator('[data-member-panel=reservation]')).toBeVisible();
  const intro=page.locator('[data-onboarding-intro-modal]');
  if(await intro.isVisible())await intro.getByRole('button',{name:'Zavřít úvod'}).click();
  const notice=page.locator('[data-email-access]');
  await expect(notice).toBeVisible();
  await notice.screenshot({path:info.outputPath('notice.png')});
  await page.locator('[data-member-plan-open]').click();
  const modal=page.locator('[data-member-planner-modal]'),send=modal.locator('[data-reservation-submit]');
  await expect(modal).toBeVisible();
  await modal.locator('[name=carId]').selectOption('car-001');
  await modal.locator('[name=note]').fill('Přijedu po obědě');
  await expect(send).toBeDisabled();
  const check=modal.locator('[data-planner-email]');
  await expect(check).toBeVisible();
  await expect(modal.locator('[data-planner-draft-status]')).toHaveText('Rozpracovaný plán uložen');
  await check.screenshot({path:info.outputPath('planner.png')});
  expect(await check.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  expect(obs.requests.some(s=>/united-club|live\/state|mailing-preference/.test(s))).toBe(false);
  await check.getByRole('button',{name:'Ověřit e-mail'}).click();
  await expect(page.locator('[data-verification-refresh]')).toBeVisible();
  await obs.switchMember({emailVerified:true});
  await page.evaluate(()=>{window.__emailVerified=true;window.dispatchEvent(new Event('focus'))});
  await expect(page.locator('[data-account-verification]')).toHaveText('OVĚŘENÝ');
  await expect(notice).toBeHidden();
  await expect.poll(()=>obs.requests.includes('GET /api/united-club')).toBe(true);
  await page.goBack();
  await page.locator('[data-member-plan-open]').click();
  await expect(modal.locator('[name=note]')).toHaveValue('Přijedu po obědě');
  await expect(send).toBeEnabled();
  await expect(check).toBeHidden();
  expect(obs.reservationWrites).toEqual([]);
  expectNoUnexpectedClientErrors(obs);
 });
}
for(const section of ['club','live'])test('unverified deep link goes to verification without fetching '+section,async({page})=>{
 const member={id:'driver',email:'verification@example.invalid',emailVerified:false};
 const obs=await prepareE2ePage(page,{authenticated:true,member,verificationHarness:true,showProgramLive:false});
 await page.goto('/member.html?section='+section);
 await expect(page.locator('[data-member-panel=account]')).toBeVisible();
 await expect(page.locator('[data-verification-refresh]')).toBeInViewport();
 expect(obs.requests.some(s=>/united-club|live\/state|mailing-preference/.test(s))).toBe(false);
 if(section==='live'){
  const nav=page.locator('.member-sidebar [data-member-section=live]');
  await expect(page.locator('[data-account-live-visibility]')).not.toBeChecked();
  await page.locator('[data-account-live-visibility]').check();
  await expect(page.locator('[data-account-live-status]')).toContainText('po ověření e-mailu');
  await expect(nav).toBeHidden();
  expect(obs.requests.some(s=>s.includes('/api/live'))).toBe(false);
  await obs.switchMember({emailVerified:true});
  await page.evaluate(()=>{window.__emailVerified=true;window.dispatchEvent(new Event('focus'))});
  await expect(page.locator('[data-account-live-status]')).toHaveText('Program LIVE je dostupný v menu.');
  await expect(nav).toBeVisible();
 }
 expectNoUnexpectedClientErrors(obs);
});
for(const [width,theme] of [[390,'dark'],[1440,'light']])test('registration checks the human challenge before Firebase and passes only the admission ticket to bootstrap '+width,async({page},info)=>{
 const obs=await prepareE2ePage(page);
 await page.addInitScript(value=>localStorage.setItem('e36UnitedAppearance',value),theme);
 await page.setViewportSize({width,height:844});
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
 let checks=0;
 await page.route('https://api.e36united.cz/api/registration-check',async route=>{
   const req=route.request();
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
   if(req.method()==='GET')return route.fulfill({headers,json:{ok:true,siteKey:'fixture'}});
   expect(req.postDataJSON()).toEqual({email:'driver@example.invalid',token:'solved'});
   checks++;return route.fulfill({headers,json:{ok:true,ticket:'fixture-pass'}});
 });
 await page.route('https://challenges.cloudflare.com/turnstile/v0/api.js**',r=>r.fulfill({contentType:'text/javascript',
  body:"window.turnstile={render(host,opts){const b=document.createElement('button');b.innerText='Potvrdit test';b.onclick=()=>opts.callback('solved');host.append(b);return 'one'},remove(){}}"}));
 await page.goto('/member.html?mode=register');
 const form=page.locator('[data-auth-form=register]');
 await form.locator('[name=name]').fill('Driver');
 await form.locator('[name=email]').fill('driver@example.invalid');
 for(const name of ['password','passwordConfirm'])await form.locator('[name='+name+']').fill('fixture-password');
 await form.getByRole('checkbox').check();
 const submit=form.locator('[type=submit]');
 await submit.click();
 await page.locator('.signup-check').screenshot({path:info.outputPath('signup.png')});
 await page.locator('.signup-check').getByRole('button',{name:'Zrušit'}).click();
 await expect(submit).toBeEnabled();await expect(form.locator('[name=name]')).toHaveValue('Driver');
 expect(obs.profileWrites).toEqual([]);
 await submit.click();
 await page.getByRole('button',{name:'Potvrdit test'}).click();
 await expect(page.locator('[data-app-view]')).toBeVisible();
 expect(checks).toBe(1);
 expect(obs.profileWrites).toEqual([{name:'Driver',nickname:'Driver',ticket:'fixture-pass'}]);
 expectNoUnexpectedClientErrors(obs);
});
