import {test,expect} from '@playwright/test';
import {commandFixture} from './command-fixture.mjs';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from './fixtures.mjs';
import {routeAdminMailing} from '../../worker/domains/mailing/index.js';
import {memberMailingPreference} from '../../worker/domains/mailing/preference.js';
import {memberRuntime} from '../helpers/admin-member-runtime.mjs';
const origin='https://e36united.cz',api='https://api.e36united.cz';
async function fixture(page){
 const c=await commandFixture(page);c.r.db.exec("UPDATE mailing_contacts SET email='member@example.invalid',normalized_email='member@example.invalid',mailing_consent_status='yes' WHERE id='linked'");
 const requests=[];let fail=false,release=null,entered=null;
 await page.route(api+'/api/admin/mailing/**',async route=>{
  const q=route.request(),url=new URL(q.url());if(q.method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,PATCH,OPTIONS'}});
  if(url.pathname.endsWith('/provider-status'))return route.fallback();requests.push(q.method()+' '+url.pathname);
  if(url.pathname.endsWith('/segments/preview')&&q.postDataJSON()?.q==='hold')await new Promise(resolve=>{release=resolve;entered?.()});
  if(fail&&url.pathname.endsWith('/segments/preview'))return route.fulfill({status:503,json:{message:'Řízeně nedostupný výpočet'},headers:{'Access-Control-Allow-Origin':'*'}});
  const request=new Request(q.url(),{method:q.method(),headers:q.headers(),...(q.postDataBuffer()?{body:q.postDataBuffer()}:{})});
  const response=await routeAdminMailing({request,env:c.r.env,url,auth:{uid:'a'},origin});return route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:await response.text()});
 });
 return {...c,requests,setFailure:value=>{fail=value},hold:()=>new Promise(resolve=>{entered=resolve}),release:()=>release?.()};
}
async function mailing(page){await page.goto('/admin.html?section=mailing&event=e');await expect(page.locator('[data-admin-panel=mailing]')).toBeVisible()}
const selection=p=>p.getByRole('dialog',{name:'Vybrat příjemce',exact:true});
async function addPoints(page,min,max){const d=selection(page);await d.getByRole('button',{name:'Přidat podmínku',exact:true}).click();await d.locator('[name=field]').selectOption('points');await d.locator('[name=min]').fill(String(min));await d.locator('[name=max]').fill(String(max));await d.getByRole('button',{name:'Potvrdit podmínku',exact:true}).click();await expect(d.locator('[data-selection-status]')).toHaveText('Výsledek je aktuální.')}

test('mailing shared selection saves exact eligible definition and preserves text, cancellation, errors and late previews',async({page},info)=>{
 const c=await fixture(page);try{
  await mailing(page);await expect(page.locator('[data-mailing-tab]')).toHaveText(['Přehled','Kampaně','Kontakty','Automatické e-maily']);await page.locator('[data-mailing-campaign-new]').click();const form=page.locator('[data-mailing-campaign-form]');await form.locator('[name=internalName]').fill('Isolated new selection');await form.locator('[name=subject]').fill('Rozpracovaný předmět');
  const opener=page.locator('[data-campaign-selection]');await opener.click();const d=selection(page);await expect(d.locator('[data-selection-apply]')).toBeEnabled();await addPoints(page,4,4);await expect(d.locator('[data-selection-summary]')).toContainText('Lze oslovit kampaní: 1');await d.getByRole('button',{name:'Použít výběr',exact:true}).click();await expect(opener).toBeFocused();await expect(form.locator('[name=subject]')).toHaveValue('Rozpracovaný předmět');
  await opener.click();await d.locator('[data-chip-edit]').filter({hasText:'Dostupné body'}).click();await d.locator('[name=min]').fill('0');await d.locator('[name=max]').fill('0');await d.getByRole('button',{name:'Potvrdit podmínku',exact:true}).click();await expect(d.locator('[data-selection-status]')).toHaveText('Výsledek je aktuální.');await page.keyboard.press('Escape');await expect(page.locator('[data-campaign-selection-summary]')).toContainText('1 lze oslovit');
  await page.locator('[data-mailing-save]').click();await expect(page.locator('[data-mailing-save-state]')).toHaveText('Uloženo');const campaign=c.r.db.prepare("SELECT * FROM mailing_campaigns WHERE internal_name='Isolated new selection'").get();expect(campaign.recipient_count).toBe(1);expect(JSON.parse(campaign.segment_definition_json).rules).toContainEqual({type:'condition',field:'points',min:4,max:4});
  await opener.click();await expect(d.locator('[data-selection-results]')).toContainText('member@example.invalid');c.setFailure(true);await d.getByRole('button',{name:'Obnovit náhled',exact:true}).click();await expect(d.locator('[role=alert]')).toHaveText('Řízeně nedostupný výpočet');await expect(d.locator('[data-selection-results]')).toContainText('member@example.invalid');await expect(d.locator('[data-selection-status]')).toContainText('není aktuální');await expect(d.locator('[data-selection-apply]')).toBeDisabled();c.setFailure(false);
  const entered=c.hold();await d.locator('[name=previewQuery]').fill('hold');await d.getByRole('button',{name:'Obnovit náhled',exact:true}).click();await entered;await d.locator('[name=previewQuery]').fill('First');await d.getByRole('button',{name:'Obnovit náhled',exact:true}).click();await expect(d.locator('[data-selection-status]')).toHaveText('Výsledek je aktuální.');const old=page.waitForResponse(r=>r.url().endsWith('/segments/preview')&&r.request().postDataJSON()?.q==='hold');c.release();await(await old).finished();await expect(d.locator('[name=previewQuery]')).toHaveValue('First');await expect(d.locator('[data-selection-results]')).toContainText('member@example.invalid');
  for(const width of [1440,390])for(const theme of ['light','dark']){await page.setViewportSize({width,height:844});await page.evaluate(value=>window.dispatchEvent(new StorageEvent('storage',{key:'e36UnitedAppearance',newValue:value})),theme);await expect(page.locator('html')).toHaveAttribute('data-theme',theme);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await page.screenshot({path:info.outputPath('selection-'+width+'-'+theme+'.png'),animations:'disabled'});}
  await page.keyboard.press('Escape');await expect(opener).toBeFocused();expect(c.r.db.prepare('SELECT COUNT(*) n FROM mailing_campaign_recipients WHERE campaign_id=?').get(campaign.id).n).toBe(0);expectNoUnexpectedClientErrors({...c.observations,consoleErrors:c.observations.consoleErrors.filter(e=>!(e.url===api+'/api/admin/mailing/segments/preview'&&e.text.includes('503')))});
 }finally{c.release();await page.close();c.r.db.close()}
});

test('mailing contacts paginate server selection, share event conditions and show truthful consent reasons',async({page})=>{
 const c=await fixture(page);try{for(let i=0;i<33;i++)c.r.db.prepare("INSERT INTO mailing_contacts(id,email,normalized_email,name) VALUES(?,?,?,?)").run('contact'+i,'person'+i+'@example.invalid','person'+i+'@example.invalid','Person '+i);
  await mailing(page);await page.locator('[data-mailing-tab=overview]').click();await expect(page.locator('[data-mailing-kpi=total]')).toHaveText('36');await expect(page.locator('[data-mailing-kpi=eligible]')).toHaveText('1');await page.locator('[data-mailing-tab=contacts]').click();await page.locator('[data-contacts-selection]').click();const d=selection(page);await expect(d.locator('[data-selection-summary]')).toContainText('Odpovídá výběru: 36');await expect(d.locator('[data-selection-results] tbody tr')).toHaveCount(25);await d.locator('[data-selection-next]').click();await expect(d.locator('[data-selection-page]')).toHaveText('Strana 2 / 2');await expect(d.locator('[data-selection-results] tbody tr')).toHaveCount(11);
  await d.locator('[name=preset]').selectOption('2');await expect(d.locator('[data-selection-status]')).toHaveText('Výsledek je aktuální.');await expect(d.locator('[data-selection-results]')).toContainText('member@example.invalid');await d.getByRole('button',{name:'Použít výběr',exact:true}).click();await expect(page.locator('[data-mailing-contact-list] tbody tr')).toHaveCount(1);expectNoUnexpectedClientErrors(c.observations);
 }finally{await page.close();c.r.db.close()}
});

test('account newsletter is voluntary, persists through real owner handler, preserves suppression and never queues email',async({page})=>{
 const o=await prepareE2ePage(page,{authenticated:true}),r=memberRuntime();try{r.db.exec("UPDATE mailing_contacts SET email='member@example.invalid',normalized_email='member@example.invalid' WHERE id='linked'");const before=r.db.prepare('SELECT id,status FROM email_outbox ORDER BY id').all();
 await page.route(api+'/api/me/mailing-preference',async route=>{const q=route.request();if(q.method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,PUT,OPTIONS'}});const response=await memberMailingPreference(new Request(q.url(),{method:q.method(),headers:q.headers(),...(q.postDataBuffer()?{body:q.postDataBuffer()}:{})}),r.env,{uid:'m'},origin);await route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),'Access-Control-Allow-Origin':'*'},body:await response.text()})});
 let updates=0;
 page.on('request',req=>{if(req.url()===api+'/api/me/mailing-preference'&&req.method()==='PUT')updates++});
 await page.goto('/member.html?section=account');
 const form=page.locator('[data-account-form]'),input=form.locator('[name=subscribed]');
 const save=form.getByRole('button',{name:/Uložit profil/}),status=form.locator('[data-account-newsletter-status]');
 await expect(page.getByRole('button',{name:'Uložit odběr'})).toHaveCount(0);
 await expect(input).toBeEnabled();await expect(input).not.toBeChecked();
 await save.click();await expect(form.locator('[data-account-save-status]')).toHaveText('Profil byl uložen.');
 expect(updates).toBe(0);
 await input.check();await save.click();await expect(status).toHaveText('Odběr novinek je zapnutý.');
 await page.reload();await expect(input).toBeChecked();
 await input.uncheck();await save.click();await expect(status).toHaveText('Odběr novinek je vypnutý.');
 await input.check();await save.click();await expect(status).toContainText('zůstává blokované');
 expect(updates).toBe(3);
 expect(r.db.prepare('SELECT id,status FROM email_outbox ORDER BY id').all()).toEqual(before);expectNoUnexpectedClientErrors(o);
 }finally{await page.close();r.db.close()}
});


test('mailing compact overview, contact details and automatic history remain readable in both themes',async({page},info)=>{
 const c=await fixture(page);try{await mailing(page);for(const width of [1440,390])for(const mode of ['light','dark']){await page.setViewportSize({width,height:844});await page.evaluate(value=>window.dispatchEvent(new StorageEvent('storage',{key:'e36UnitedAppearance',newValue:value})),mode);await expect(page.locator('html')).toHaveAttribute('data-theme',mode);for(const tab of ['overview','contacts','transactional']){await page.locator('[data-mailing-tab='+tab+']').click();const area=page.locator('[data-mailing-area='+tab+']');await expect(area).toBeVisible();if(tab==='contacts'){await area.locator('tbody tr').filter({hasText:'member@example.invalid'}).getByText('Souhlas a zdroje',{exact:true}).click()}if(tab==='transactional'){await expect(area.locator('[data-transactional-preview]')).toBeHidden();const filters=area.locator('[data-transactional-filters]>.admin-mobile-filters');if(await filters.isVisible()&&!await filters.evaluate(n=>n.open))await filters.locator(':scope>summary').click();await area.locator('[name=area]').selectOption('account');await expect(area.locator('[name=kind] option')).toHaveCount(4);}expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);await area.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath(tab+'-'+width+'-'+mode+'.png'),animations:'disabled'});}}expectNoUnexpectedClientErrors(c.observations);
 }finally{await page.close();c.r.db.close()}
});

test('account preference retry preserves the explicit choice when only the profile was saved',async({page})=>{
 const obs=await prepareE2ePage(page,{authenticated:true});
 let writes=0;
 await page.route(api+'/api/me/mailing-preference',route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,PUT,OPTIONS'}});
   if(route.request().method()!=='PUT')return route.fallback();
   writes++;
   return route.fulfill({headers:{'Access-Control-Allow-Origin':'*'},json:{subscribed:writes>1,eligibility:{status:'eligible'}}});
 });
 await page.goto('/member.html?section=account');
 const form=page.locator('[data-account-form]'),input=form.locator('[name=subscribed]'),save=form.locator('[type=submit]');
 await input.check();await save.click();
 await expect(form.locator('[data-account-save-status]')).toContainText('Profil je uložený. Odběr se nepodařilo uložit.');
 await expect(input).toBeChecked();await expect(input).toBeEnabled();
 await save.click();await expect(form.locator('[data-account-newsletter-status]')).toHaveText('Odběr novinek je zapnutý.');
 expect(writes).toBe(2);expectNoUnexpectedClientErrors(obs);
});
