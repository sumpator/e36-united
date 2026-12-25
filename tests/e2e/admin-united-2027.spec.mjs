import {readFileSync} from 'node:fs';
import {test,expect} from '@playwright/test';
import {commandFixture} from './command-fixture.mjs';
import {expectNoUnexpectedClientErrors} from './fixtures.mjs';
import {routeAdminMailing} from '../../worker/domains/mailing/index.js';
import {routeFio} from '../../worker/domains/fio.js';

const origin='https://e36united.cz';
async function setup(page){
  const c=await commandFixture(page);
  await page.route(origin+'/assets/images/mailing/united-cars.jpg',route=>route.fulfill({
    contentType:'image/jpeg',body:readFileSync(new URL('../../assets/images/mailing/united-cars.jpg',import.meta.url))
  }));
  const calls=[];
  await page.route('https://api.e36united.cz/api/admin/**',async route=>{
    const q=route.request(),url=new URL(q.url()),bank=url.pathname.endsWith('/fio');
    if(!bank&&(!url.pathname.includes('/mailing/')||url.pathname.endsWith('/provider-status')))return route.fallback();
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
    calls.push(q.method()+' '+url.pathname);
    if(bank&&q.method()==='POST')expect(q.postDataJSON().action).toBe('mode');
    const request=new Request(q.url(),{method:q.method(),headers:q.headers(),...(q.postDataBuffer()?{body:q.postDataBuffer()}:{})});
    const response=await (bank?routeFio:routeAdminMailing)({request,env:c.r.env,url,auth:{uid:'a'},origin});
    return route.fulfill({status:response.status,headers:{...Object.fromEntries(response.headers),...headers},body:await response.text()});
  });
  return {...c,serviceCalls:calls};
}
const go=(page,section)=>page.goto('/admin.html?section='+section+'&event=e');
async function snapshot(page,info,filename){
  const width=page.viewportSize().width;
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
  await page.screenshot({path:info.outputPath(filename+'-'+width+'.png')});
}
for(const [width,theme] of [[1440,'light'],[390,'dark']]){
  test('United admin capacity preview, live price and plans '+width,async({page},info)=>{
    await page.setViewportSize({width,height:920});const c=await setup(page);
    try{
      c.r.db.exec(`UPDATE event_accommodation_options SET units_total=20,nightly_min_people=2,person_price_czk=680,bedding_fee_per_person_czk=61,city_tax_basis='calendar_day',city_tax_per_person_per_night_czk=15 WHERE id='cab';
        INSERT INTO members(id,member_code,email,name,role) VALUES('d','EU-PLAN','draft@example.invalid','Rozpracováno','member');
        INSERT INTO member_planner_drafts(member_id,event_id,draft_id,payload_json,source_created_at,expires_at) VALUES('d','e','draft-id','{}','2026-04-04','2099-01-01');`);
      await go(page,'reservations');
      await expect(page.locator('[data-agenda] [data-u-go=approved] b')).toHaveText('1');
      await page.evaluate(t=>window.dispatchEvent(new StorageEvent('storage',{key:'e36UnitedAppearance',newValue:t})),theme);
      if(width<900)await page.locator('[data-portal-menu-open]').click();
      await page.locator(width<900?'[data-portal-sheet-dialog] [data-stay-link]':'.admin-section-nav [data-stay-link]').click();
      const card=page.locator('[data-accommodation-id=cab]'),other=page.locator('[data-accommodation-id]:not([data-accommodation-id=cab])').first();
      await expect(card).toContainText('19 z 20');
      const height=(await other.boundingBox()).height;
      await card.locator('[data-accommodation-disclosure=photos] summary').click();
      expect((await other.boundingBox()).height).toBeCloseTo(height,2);
      await card.locator('[data-accommodation-disclosure=photos] summary').click();
      await card.locator('[data-accommodation-disclosure=configuration] summary').click();
      await expect(card.locator('[data-price-result]')).toHaveText(/2\s?932/);
      await card.locator('[data-price-step="-1"]').click();
      await expect(card.locator('[data-price-result]')).toHaveText(/2\s?826/);
      await snapshot(page,info,'cabin');
      await card.locator('[data-dashboard-drill]').first().click();
      await expect(page.locator('[data-admin-panel=reservations]')).toBeVisible();
      await page.locator('[data-agenda] [data-u-go=plans]').click();
      await expect(page.locator('[data-server-plans]')).toContainText('Rozpracováno');
      await snapshot(page,info,'plans');
      await page.locator('[data-reservation-search]').fill('neexistuje');
      await expect(page.locator('[data-server-plans] h3')).toHaveText('Uložené plány · 0');
      await page.locator('[data-reservation-search]').fill('Rozpracovano');
      await expect(page.locator('[data-server-plans] h3')).toHaveText('Uložené plány · 1');
      expect(c.writes).toEqual([]);expectNoUnexpectedClientErrors(c.observations);
    }finally{c.r.db.close()}
  });
  test('United admin AI draft remains editable and never sends '+width,async({page},info)=>{
    await page.setViewportSize({width,height:910});const c=await setup(page);
    try{
      c.r.env.MAILING_AI_WORKERS_FREE='1';
      c.r.env.AI={run:async()=>({response:{clarification:'',filters:[{field:'reservationStatus',edition:'selected',values:['approved']}],
        subject:'Jedeme na United',preheader:'Připrav se na víkend',message:'Ahoj, mrkni na svou registraci.',link:'account'}})};
      await go(page,'mailing');
      await expect(page.locator('[data-ai-audience]')).toBeVisible();
      await page.evaluate(t=>window.dispatchEvent(new StorageEvent('storage',{key:'e36UnitedAppearance',newValue:t})),theme);
      await page.getByRole('button',{name:'Hosté v chatkách',exact:true}).click();
      await expect(page.locator('[data-ai-audience]')).toHaveValue('Schválené registrace s chatkou na vybraný ročník');
      await expect(page.locator('[data-ai-brief]')).toHaveValue(/kontrolu počtu osob/);
      expect(c.serviceCalls.some(call=>call.startsWith('POST'))).toBe(false);
      await page.locator('[data-ai-audience]').fill('Schválené registrace na sraz');
      await page.locator('[data-ai-brief]').fill('Připomeň kontrolu registrace před cestou.');
      await snapshot(page,info,'mail');
      await page.locator('[data-ai-generate]').click();
      const subject=page.locator('[data-mailing-campaign-form] [name=subject]');
      await expect(subject).toHaveValue('Jedeme na United');
      await expect(page.locator('[data-campaign-selection-summary]')).toContainText('Oslovit lze');
      await subject.fill('Připrav se na United');
      await expect(page.locator('[data-mailing-preview-subject]')).toHaveText('Připrav se na United');
      expect(c.serviceCalls.filter(url=>url.startsWith('POST')&&url!=='POST /api/admin/mailing/render-preview')).toEqual(['POST /api/admin/mailing/assistant']);
      expect(c.r.writes).toBe(0);expectNoUnexpectedClientErrors(c.observations);
    }finally{c.r.db.close()}
  });
}
test('United admin bulk approval only touches selected public photos',async({page})=>{
  const c=await setup(page);
  try{
    c.r.db.exec(`UPDATE gallery_submissions SET status='pending';
      INSERT INTO gallery_submissions(id,member_id,car_id,r2_key,caption,status) VALUES('g2','m','c','private/m/g2','Synthetic','pending'),('g3','n','cn','private/n/g3','Other','pending');`);
    await go(page,'members');
    await page.locator('.admin-section-nav [data-admin-jump=photos]').click();
    await page.locator('[data-pick-author=m]').click();
    await expect(page.locator('[data-photo-pick][aria-pressed=true]')).toHaveCount(2);
    page.once('dialog',d=>d.accept());
    await page.locator('[data-photos-approve]').click();
    await expect(page.locator('[data-photo-result]')).toContainText('Potvrzeno 2 z 2');
    expect(c.r.db.prepare("SELECT id FROM gallery_submissions WHERE status='approved' ORDER BY id").all().map(row=>row.id)).toEqual(['g','g2']);
    expect(c.writes.map(row=>row.component)).toEqual(['gallery','gallery']);
    expectNoUnexpectedClientErrors(c.observations);
  }finally{c.r.db.close()}
});
test('United admin bank requires preview first, and member links preserve Back',async({page},info)=>{
  const c=await setup(page);
  try{
    c.r.db.exec("UPDATE events SET payment_test_mode=0,payment_iban='CZ7920100000002400222222' WHERE id='e'");
    c.r.env.FIO_READ_TOKEN='TESTREADONLY'.repeat(4);
    await go(page,'dashboard');
    await page.locator('[data-open-fio]').click();
    await expect(page.locator('[data-fio-mode=auto]')).toBeDisabled();
    page.once('dialog',d=>d.accept());
    await page.locator('[data-fio-mode=suggest]').click();
    await expect(page.locator('[data-fio-mode=suggest]')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('[data-fio-mode=auto]')).toBeDisabled();
    await snapshot(page,info,'fio');
    expect(c.serviceCalls.filter(url=>url.startsWith('POST'))).toEqual(['POST /api/admin/fio']);
    await page.goto('/admin.html?section=members&event=e&member=m');
    const dialog=page.locator('[data-member-dialog]');
    await expect(dialog.locator('.u-member-tabs button')).toHaveCount(8);
    await dialog.locator('[data-member-section=payments]').click();
    await dialog.locator('[data-member-reservation=r]').click();
    await expect(page.locator('[data-reservation-drawer]')).toBeVisible();
    await page.goBack();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-member-section=payments]')).toHaveAttribute('aria-pressed','true');
    expectNoUnexpectedClientErrors(c.observations);
  }finally{c.r.db.close()}
});
test('United admin 2027 tent and no lodging are independent, dashboard prepares a draft only',async({page},info)=>{
  const c=await setup(page);
  try{
    c.r.db.exec(`UPDATE events SET is_current=0;
      INSERT INTO events(id,year,title,is_current,starts_on,ends_on) VALUES('united-2027',2027,'United 2027',1,'2027-06-11','2027-06-13');
      INSERT INTO reservations(id,event_id,member_id,accommodation,status) VALUES
        ('tent-1','united-2027','n','Stan','pending'),('none-1','united-2027','m','Bez ubytování','approved'),
        ('old-tent','united-2027','a','Stan','cancelled');`);
    await page.goto('/admin.html?section=dashboard&event=united-2027');
    await page.locator('.admin-section-nav [data-stay-link]').click();
    const stays=page.locator('[data-other-stays]');
    for(const id of ['tents','noLodging'])await expect(stays.locator('[data-u-go='+id+'] b')).toHaveText('1');
    await stays.locator('[data-u-go=tents]').click();
    const records=page.locator('[data-reservation-list] tr[data-reservation-open]');
    await expect(records).toHaveCount(1);await expect(records).toHaveAttribute('data-reservation-open','tent-1');
    await page.goBack();
    await stays.locator('[data-u-go=noLodging]').click();
    await expect(records).toHaveCount(1);await expect(records).toHaveAttribute('data-reservation-open','none-1');
    await page.locator('.admin-section-nav [data-portal-target=dashboard]').click();
    await page.locator('[data-remind-plans]').click();
    await expect(page.locator('[data-ai-audience]')).toHaveValue(/uloženým plánem/);
    await expect(page.locator('[data-ai-brief]')).toHaveValue(/nedrží místo/);
    await snapshot(page,info,'reminder');
    expect(c.serviceCalls.some(call=>call.startsWith('POST'))).toBe(false);expect(c.writes).toEqual([]);
    expectNoUnexpectedClientErrors(c.observations);
  }finally{c.r.db.close()}
});
for(const [width,theme] of [[1440,'dark'],[390,'light']]){
  test('United admin conversation · select, narrow, edit, undo and confirm recipients '+width,async({page},info)=>{
    await page.setViewportSize({width,height:920});const c=await setup(page);
    try{
      c.r.db.exec(`UPDATE reservations SET meal_items='[{"kind":"breakfast","quantity":1},{"kind":"dinner","quantity":2}]' WHERE id='r';
        UPDATE cars SET color='červená' WHERE id='c2';
        UPDATE mailing_contacts SET email='member@example.invalid',normalized_email='member@example.invalid',mailing_consent_status='yes' WHERE id='linked';`);
      await go(page,'mailing');
      const input=page.locator('[data-ai-audience]'),log=page.locator('[data-ai-log]');
      await expect(input).toBeVisible();
      await page.evaluate(t=>window.dispatchEvent(new StorageEvent('storage',{key:'e36UnitedAppearance',newValue:t})),theme);
      const send=async value=>{await input.fill(value);await input.press('Enter')};
      await send('Všem co mají modré auto z Prahy');
      await expect(page.locator('[data-ai-campaign] [role=status]')).toContainText('prahy');
      await send('Pošli na členy s registrací');
      await expect(log).toContainText('Co jim chceš říct?');
      await send('Jen s polopenzí');
      await expect(log).toContainText('Polopenze');
      await expect(log).toContainText('Oslovit lze 1 z 1');
      await snapshot(page,info,'conversation');
      await send('Popros o kontrolu stravování');
      const field=page.locator('[data-mailing-campaign-form] [name=subject]'),summary=page.locator('[data-campaign-selection-summary]');
      await expect(field).toHaveValue('Sedí vám jídlo na víkend?');
      await expect(summary).toContainText('Polopenze');
      const follow=page.locator('[data-ai-follow]'),undo=page.locator('[data-ai-undo]');
      const refine=async value=>{await follow.fill(value);await follow.press('Enter')};
      await refine('Předmět: Máš hlad?');
      await expect(field).toHaveValue('Máš hlad?');await undo.click();
      await expect(field).toHaveValue('Sedí vám jídlo na víkend?');
      await refine('Vynech ty s červeným autem');
      const use=page.getByRole('button',{name:'Použít nové příjemce'});
      await expect(use).toBeVisible();await expect(summary).not.toContainText('Červená');
      await snapshot(page,info,'assistant-edit');
      await use.click();
      await expect(summary).toContainText('Červená');
      await expect(summary).toContainText('Oslovit lze 0 z 0');
      await undo.click();await expect(summary).toContainText('Oslovit lze 1 z 1');
      await refine('Zkrať text');await expect(page.locator('[data-ai-changes]')).toContainText('Upravený text');
      await expect(field).toHaveValue('Sedí vám jídlo na víkend?');
      expect(c.serviceCalls.filter(x=>x.startsWith('POST')&&!/\/(assistant|render-preview)$/.test(x))).toEqual([]);
      expect(c.r.writes).toBe(0);expectNoUnexpectedClientErrors(c.observations);
    }finally{c.r.db.close()}
  });
}
test('United admin conversation · previous server supports basic filters and refuses missing filters',async({page})=>{
  const c=await setup(page);
  try{
    await page.route('https://api.e36united.cz/api/admin/mailing/segments/config',async route=>{
      if(route.request().method()==='OPTIONS')return route.fallback();
      const request=new Request(route.request().url()),url=new URL(request.url);
      const config=await (await routeAdminMailing({request,url,env:c.r.env,auth:{uid:'a'},origin})).json();
      delete config.assistantVersion;
      for(const field of ['mealPlan','mealKind','carColor','primaryCarColor'])delete config.fields[field];
      return route.fulfill({json:config,headers:{'Access-Control-Allow-Origin':'*'}});
    });
    await go(page,'mailing');
    const input=page.locator('[data-ai-audience]');
    await input.fill('Registrovaní 2026 s polopenzí');
    await input.press('Enter');
    await expect(page.locator('[data-ai-campaign] [role=status]')).toContainText('vyžaduje novou verzi serveru');
    expect(c.serviceCalls.some(x=>x.startsWith('POST'))).toBe(false);
    await input.fill('Členové s registrací, popros o kontrolu rezervace');
    await input.press('Enter');
    await expect(page.locator('[data-campaign-selection-summary]')).toContainText('Ročník 2026');
    await expect(page.locator('[data-ai-changes]')).toContainText('místní šablonu');
    await expect(page.locator('[data-mailing-preview-subject]')).toContainText('Sedí počet lidí');
    expect(c.serviceCalls.filter(x=>x.startsWith('POST')&&!/\/(segments\/preview|render-preview)$/.test(x))).toEqual([]);
    expect(c.r.writes).toBe(0);expectNoUnexpectedClientErrors(c.observations);
  }finally{c.r.db.close()}
});
