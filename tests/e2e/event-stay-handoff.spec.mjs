import {reservationMeals,kitchenMeals} from '../../worker/domains/reservations/meals.js';
import {readFileSync} from 'node:fs';
import {commandFixture} from './command-fixture.mjs';
import {test,expect} from '@playwright/test';
import {prepareE2ePage} from './fixtures.mjs';
import {memberRuntime} from '../helpers/admin-member-runtime.mjs';
import {getPublicCurrentEvent,getAdminReservations,patchAdminReservation} from '../../worker/domains.js';
import {getCurrentReservation,putCurrentReservation} from '../../worker/domains/reservations/index.js';
import {getPreliminaryReservation,putPreliminaryReservation} from '../../worker/domains/reservations/preliminary.js';
import {submitReservationRequest,reviewReservationRequest} from '../../worker/domains/reservations/requests.js';
import {transactionalContent} from '../../worker/domains/mailing/transactional.js';
import {renderTransactionalEmail} from '../../worker/domains/mailing/transactional-template.js';

const origin='https://e36united.cz', auth={uid:'n'}, admin={uid:'a'};
const request=(body,method='PUT')=>new Request(origin,{method,body:JSON.stringify(body)});
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS','Content-Type':'application/json'};
const money=value=>new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:0}).format(value);
const cases=[
  {index:0,type:'full_weekend',departure:'Neděle',nights:2,at:'2027-01-19T12:00:00Z',admission:500,amount:500,tent:true},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,amount:1460,plan:true},
  {index:0,type:'full_weekend',departure:'Neděle',nights:2,amount:2300},
  {index:2,type:'saturday_only',departure:'Neděle',nights:1,amount:1460},
  {index:3,type:'day_visit',departure:'Stejný den',nights:0,amount:0},
  {index:0,type:'full_weekend',departure:'Neděle',nights:2,amount:0,without:true},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-31T22:59:59Z',admission:500,amount:2042},
  {index:0,type:'full_weekend',departure:'Neděle',nights:2,at:'2027-01-15T12:00:00Z',admission:500,amount:3432},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-31T23:00:00Z',admission:600,amount:2142},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-10T12:00:00Z',admission:500,people:1,amount:1951},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-09T12:00:00Z',admission:500,people:4,amount:3584},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-11T12:00:00Z',admission:500,people:5,amount:4355},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-12T12:00:00Z',admission:500,people:1,hotel:true,amount:3751},
  {index:1,type:'friday_only',departure:'Sobota',nights:1,at:'2027-01-13T12:00:00Z',admission:500,people:5,hotel:true,amount:4905},
];

async function checkAdmission(root,amount){
  const line=root.locator('[data-planner-admission]'),toggle=line.locator('summary');
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveText('Vjezd za auto '+amount+' Kč '+(amount===500?'do 31. 1. 2027':'od 1. 2. 2027'));
  const detail=line.locator('details > div');
  await expect(detail).toBeHidden();
  await toggle.click();
  await expect(detail).toBeVisible();
  await expect(detail).toContainText('Na místě bez registrace zaplatíš 800 Kč');
  if(amount===500)await expect(detail).toContainText('Od 1. 2. 2027 stojí vjezd 600 Kč');
  else await expect(line).not.toContainText('500 Kč');
  await toggle.click();
  await expect(detail).toBeHidden();
}

for(const entry of cases)test('public planner to approval and mail: '+entry.type+(entry.at?' United 2027 '+entry.at:'')+(entry.without?' without lodging':''),async({page,browser},info)=>{
  const {db,env}=memberRuntime();
  const eventId=entry.at?'united-2027':'e';
  if(entry.at)await page.addInitScript(theme=>{if(window===window.top)localStorage.setItem('e36UnitedAppearance',theme)},entry.admission===600?'dark':'light');
  const adminPage=await browser.newPage();
  const adminFixture=await commandFixture(adminPage);
  await adminPage.route('https://api.e36united.cz/api/admin/reservations?**',async route=>{
    const response=await getAdminReservations({...env,ADMIN_READ:true},new URL(route.request().url()),origin);
    await route.fulfill({status:response.status,headers,body:await response.text()});
  });
  try {
    if(entry.at){
      env.clock=()=>new Date(entry.at);
      const tariffs=readFileSync(new URL('../../db/operations/united-2027-tariffs.sql',import.meta.url),'utf8');
      db.exec(tariffs);
      db.exec(`UPDATE events SET is_current=0;
        INSERT OR IGNORE INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,units_total,capacity_per_unit)
          VALUES('united-2027-brick','united-2027','Chatka zděná','cabin','limited',2,4),('united-2027-apartment','united-2027','Hotelový apartmán','apartment','limited',1,5);
        UPDATE events SET is_current=1,registration_status='open' WHERE id='united-2027';
        INSERT INTO cars(id,member_id,model) VALUES('car-001','n','E36');`);
      db.exec(tariffs);
      adminFixture.r.db.exec(tariffs);
    }else db.exec(`UPDATE events SET year=2099,title='United 2099',starts_on='2099-07-03',ends_on='2099-07-05',admission_registered_czk=0,registration_status='${entry.plan?'closed':'open'}' WHERE id='e';
      INSERT INTO event_preliminary_settings(event_id,enabled,write_token) VALUES('e',1,'test');
      INSERT INTO cars(id,member_id,model) VALUES('car-001','n','E36');
      INSERT OR IGNORE INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,units_total,capacity_per_unit,unit_price_czk,person_price_czk,bedding_fee_per_person_czk,city_tax_per_person_per_night_czk)
      VALUES('brick','e','Chatka zděná','cabin','limited',20,4,740,250,60,50)`);
    await prepareE2ePage(page,{cars:[{id:'car-alt',nickname:'Druhé auto',model:'320i',body:'Sedan',primary:false,photos:[]},{id:'car-001',nickname:'Estoril',model:'328i',body:'Coupé',primary:true,photos:[]}]});
    for(const path of ['events/current','reservations/current','preliminary-reservations/current']){
      await page.route('https://api.e36united.cz/api/'+path,async route=>{
        const q=route.request(),method=q.method();if(method==='OPTIONS')return route.fulfill({status:204,headers});
        if(entry.admission===600 && method==='PUT' && path==='reservations/current'){
          const stale={...q.postDataJSON(),quotedTotalCzk:2042};
          const rejected=await putCurrentReservation(request(stale),env,auth,origin);
          expect(rejected.status).toBe(409);
          expect((await rejected.json()).error).toBe('quote_changed');
        }
        let response;
        if(path==='events/current')response=await getPublicCurrentEvent(env,origin);
        else if(path==='reservations/current')response=method==='GET'?await getCurrentReservation(env,auth,origin):await putCurrentReservation(request(q.postDataJSON()),env,auth,origin);
        else response=method==='GET'?await getPreliminaryReservation(env,auth,origin):await putPreliminaryReservation(request(q.postDataJSON()),env,auth,origin);
        await route.fulfill({status:response.status,headers,body:await response.text()});
      });
    }
    const expected=entry.tent?entry.admission:entry.at?entry.admission+Math.max(entry.people||2,entry.hotel?4:2)*(entry.hotel?790:680)*entry.nights+(entry.people||2)*(61+15*(entry.nights+1)):entry.without||entry.index===3?0:entry.nights*(740+2*50)+2*(250+60);
    expect(expected).toBe(entry.amount);
    await page.goto('/index.html#planer');
    await page.locator('[data-stay-index="'+entry.index+'"]').click();
    if(entry.at)await checkAdmission(page.locator('[data-planner]'),entry.admission);
    if(entry.tent){
      await page.locator('[data-choice-group=sleep] [data-value="Stan"]').click();
      await expect(page.locator('[data-camp-notice]')).toContainText('negarantuje');
      await expect(page.locator('[data-camp-notice]')).not.toContainText('bez ubytování');
      await expect(page.locator('[data-planner-accommodation-option-step]')).toBeHidden();
    }
    if(entry.hotel)await page.locator('[data-choice-group=sleep] [data-value="Apartmán"]').click();
    for(let n=2;n<(entry.people||2);n++)await page.locator('[data-people-plus]').click();
    if(entry.people===1)await page.locator('[data-people-minus]').click();
    if(entry.without)await page.locator('[data-choice-group=sleep] [data-value="Bez ubytování"]').click();
    await expect(page.locator('[data-public-total]')).toContainText(money(expected)+' Kč');
    if(entry.at&&!entry.people&&entry.nights===1){
      for(const width of [1440,390]){
        await page.setViewportSize({width,height:900});await page.locator('[data-public-total]').scrollIntoViewIfNeeded();
        await page.screenshot({path:info.outputPath('2027-price-'+width+'.png')});
      }
    }
    if(entry.at)await expect(page.locator('[data-context-day-meta]').first()).toHaveText(entry.nights===1?'1 noc':'2 noci');
    await page.reload();
    await expect(page.locator('[data-public-total]')).toContainText(money(expected)+' Kč');
    await page.locator('[data-planner-mail]').click();await page.locator('[data-planner-login]').click();
    const login=page.locator('[data-auth-form=login]');
    await login.locator('[name=email]').fill('driver@example.invalid');await login.locator('[name=password]').fill('isolated-test');await login.locator('[type=submit]').click();
    await expect(page.locator('[data-member-panel=reservation]')).toBeVisible();
    const intro=page.locator('[data-onboarding-intro-modal]');
    await page.addLocatorHandler(intro,()=>intro.getByRole('button',{name:'Zavřít úvod',exact:true}).click());
    const modal=page.locator('[data-member-planner-modal]'),open=page.locator('[data-member-plan-open]');
    async function checkForm(){await open.click();await expect(modal.locator('[data-car-select]')).toHaveValue('car-001');await expect(modal.locator('[data-car-select-hint]')).toBeHidden();await expect(modal.locator('[name=departure]')).toHaveValue(entry.departure);await expect(modal.locator('[data-admission-summary]')).toContainText('Celkem: '+money(expected)+' Kč');}
    async function submit(path){const response=page.waitForResponse(x=>x.request().method()==='PUT'&&new URL(x.url()).pathname==='/api/'+path);await modal.locator('[data-reservation-submit]').click();const got=await response;expect(got.status(),await got.text()).toBe(200);return await got.json();}
    if(entry.at){
      const strip=page.locator('[data-reservation-admission]');
      await expect(strip).toBeVisible();
      for(const panel of [strip,page.locator('[data-overview-admission]')]){
        await expect(panel.locator('.admission-rate[aria-current=true] strong')).toHaveText(entry.admission+' Kč');
        await expect(panel.locator('.admission-rate strong,.admission-rate s')).toHaveText(['500 Kč','600 Kč','800 Kč']);
        await expect(panel.locator('.admission-rate>span')).toHaveText(['do 31. 1. 2027','od 1. 2. 2027','Na místě bez registrace']);
        await expect(panel.locator('s')).toHaveCount(entry.admission===600?1:0);
      }
      const positions=await page.evaluate(()=>['[data-reservation-summary]','[data-reservation-admission]','[data-member-plan-open]'].map(selector=>{
        const {top,bottom}=document.querySelector(selector).getBoundingClientRect();return {top,bottom};
      }));
      const [stay,fee,action]=positions;
      expect(fee.top).toBeGreaterThanOrEqual(stay.bottom-1);
      expect(fee.bottom).toBeLessThanOrEqual(action.top+1);
    }
    await checkForm();
    if(entry.at)await checkAdmission(modal,entry.admission);
    if(entry.tent){
      await expect(modal.locator('[data-member-sleep="Stan"]')).toHaveAttribute('aria-pressed','true');
      await expect(modal.locator('[data-camp-notice]')).toContainText('zaplatíš přímo v kempu');
      await expect(modal.locator('[data-camp-notice]')).not.toContainText('bez ubytování');
      await expect(modal.locator('[name=accommodationUnits]')).toHaveValue('0');
      await expect(modal.locator('[data-accommodation-preview]')).toBeHidden();
      await expect(modal.locator('[data-member-accommodation-gallery]')).toHaveCount(0);
    }
    if(entry.at&&!entry.tent){
      const step=modal.locator('.planner-step--sleep'),details=step.locator('.member-planner-step-controls [data-reservation-price-details]');
      await details.locator('summary').click();
      await expect(details.locator('.reservation-price-total')).toContainText(money(expected-entry.admission));
      const choices=await step.locator('[data-member-sleep-options]').boundingBox(),box=await details.boundingBox();
      expect(box.y).toBeGreaterThanOrEqual(choices.y+choices.height-1);
      expect(box.x+box.width).toBeLessThanOrEqual(choices.x+choices.width+1);
      const gallery=step.locator('[data-member-accommodation-preview-slot] [data-member-accommodation-gallery]');
      await expect(gallery).toBeVisible();
      if(entry.nights===1&&!entry.people){
        for(const width of [1440,390]){
          await page.setViewportSize({width,height:900});
          await step.scrollIntoViewIfNeeded();
          const photo=await gallery.boundingBox(),price=await details.boundingBox();
          if(width===1440)expect(photo.x).toBeGreaterThanOrEqual(price.x+price.width-1);
          else expect(photo.y).toBeGreaterThanOrEqual(price.y+price.height-1);
          await page.screenshot({path:info.outputPath('member-price-'+width+'.png'),animations:'disabled'});
        }
      }
    }
    if(entry.at){
      await expect(modal).toContainText(entry.nights===1?'1 noc':'2 noci');
      expect(db.prepare('SELECT starts_on,ends_on FROM events WHERE id=?').get(eventId)).toMatchObject({starts_on:'2027-06-11',ends_on:'2027-06-13'});
    }
    if(entry.plan){
      const saved=await submit('preliminary-reservations/current');expect(saved.preliminary.preferences.departure).toBe(entry.departure);
      expect(db.prepare("SELECT count(*) n FROM reservations WHERE member_id='n'").get().n).toBe(0);
      db.exec("UPDATE events SET registration_status='open' WHERE id='e'");
      await page.reload();await checkForm();
    }
    const saved=(await submit('reservations/current')).reservation;
    expect(saved).toMatchObject({attendanceType:entry.type,departure:entry.departure,stayNights:entry.nights,amountDueCzk:expected,eventId});
    if(entry.at){
      await expect(page.locator('[data-reservation-state-label]')).toContainText(/ČEKÁ/);
      await expect(page.locator('[data-booked-services] a[href^="tel:"],[data-booked-services] [data-unit-allocation]')).toHaveCount(0);
      await expect(page.locator('[data-overview-open=reservation]')).not.toHaveClass(/is-complete/);
      await expect(page.locator('[data-reservation-car-select]')).toBeHidden();
      await expect(page.locator('[data-registration-car-action]')).toBeVisible();
      env.clock=()=>new Date('2027-02-02T12:00:00Z');
    }
    const approved=await patchAdminReservation(request({status:'approved'},'PATCH'),env,admin,saved.id,origin);
    expect(approved.status,await approved.clone().text()).toBe(200);
    async function verify(expectedStay,total,template='reservation_approved'){
      const current=(await(await getCurrentReservation(env,auth,origin,saved.id)).json()).reservation;
      expect(current).toMatchObject({status:'approved',departure:expectedStay.departure,stayNights:expectedStay.nights,amountDueCzk:total});
      expect(current.payment).toMatchObject({amountDueCzk:total,remainingCzk:total});
      const row=db.prepare('SELECT r.attendance_type,r.amount_due_czk,a.nights FROM reservations r LEFT JOIN reservation_accommodation a ON a.reservation_id=r.id WHERE r.id=?').get(saved.id);
      expect(row).toMatchObject({attendance_type:expectedStay.type,amount_due_czk:total,nights:total&&!expectedStay.tent?expectedStay.nights:null});
      const items=(await(await getAdminReservations(env,new URL(origin+'/?eventId='+eventId),origin)).json()).reservations;
      expect(items.find(x=>x.id===saved.id)).toMatchObject({departure:expectedStay.departure,stayNights:expectedStay.nights,amountDueCzk:total});
      await adminPage.goto('/admin.html?section=reservations&event='+eventId+'&reservation='+saved.id);
      const card=adminPage.locator('[data-reservation-drawer] article[data-reservation-id="'+saved.id+'"]');
      await expect(card.locator('.command-stay dt').filter({hasText:'Odjezd'}).locator('+ dd')).toHaveText(expectedStay.departure);
      await expect(card.locator('.command-stay dt').filter({hasText:'Počet nocí účasti'}).locator('+ dd')).toHaveText(String(expectedStay.nights));
      await expect(card.locator('dt').filter({hasText:'Cena registrace'}).locator('+ dd')).toContainText(money(total));
      const outbox=db.prepare("SELECT * FROM email_outbox WHERE reservation_id=? AND template_key=?").get(saved.id,template);
      const mail=renderTransactionalEmail(template,await transactionalContent(env,outbox));
      if(expectedStay.tent){
        expect(current).toMatchObject({accommodation:'Stan',accommodationUnits:0,accommodationSnapshot:null});
        expect(items.find(x=>x.id===saved.id)).toMatchObject({accommodation:'Stan',accommodationUnits:0,capacityConflict:false});
        await expect(card.locator('.admin-drawer-accommodation')).toContainText('Stan');
        await expect(card.locator('.admin-drawer-accommodation')).toContainText('Platba přímo v kempu');
        expect(mail.text).toContain('Ubytování: Stan');
        expect(mail.text).toContain('negarantuje jejich dostupnost');
      }
      const compact=mail.text.replace(/\s/g,'');
      expect(compact).toContain('Odjezd:'+expectedStay.departure.replace(/\s/g,''));expect(compact).toContain('Početnocíúčasti:'+expectedStay.nights);expect(compact).toContain('Celkem:'+total+',00Kč');
      await page.reload();await expect(page.locator('[data-reservation-summary]')).toContainText(expectedStay.nights?expectedStay.departure.toLowerCase():'Bez noclehu');
    }
    await verify(entry,expected);
    if(entry.at){
      await expect(page.locator('[data-overview-admission]')).toHaveCount(0);
      await expect(page.locator('[data-reservation-admission]')).toBeEmpty();
      await expect(page.locator('[data-reservation-summary] > div').filter({hasText:'VSTUPNÉ'})).toContainText(entry.admission+' Kč');
    }
    if(entry.tent){
      expect(saved).toMatchObject({accommodation:'Stan',accommodationUnits:0});
      await expect(page.locator('[data-reservation-summary]')).toContainText('Stan');
      await expect(page.locator('[data-reservation-summary]')).toContainText('Platba na místě v kempu');
      expect(saved.accommodationSnapshot).toBeFalsy();
      expect(db.prepare('SELECT COUNT(*) AS n FROM reservation_accommodation WHERE reservation_id=?').get(saved.id).n).toBe(0);
    }
    if(entry.at&&!entry.tent){
      const guests=entry.people||2,units=Math.ceil(guests/(entry.hotel?5:4)),distribution=units===2?[3,2]:[guests];
      expect(saved.accommodationSnapshot.unitGuests).toEqual(distribution);
      expect(saved.accommodationSnapshot.unitCount).toBe(units);
      await expect(page.locator('[data-booked-services]')).not.toContainText(/Jednotka |United Classic Cars|IČO|\+420/);
      await expect(page.locator('[data-reservation-summary] .member-summary-accommodation')).toContainText(units+'×');
      const allocation=page.locator('[data-payments-list] [data-unit-allocation]');
      await expect(allocation).toContainText('Jednotka 1: '+distribution[0]);
      const row=db.prepare('SELECT people_count,unit_count,total_czk FROM reservation_accommodation WHERE reservation_id=?').get(saved.id);
      expect(row).toMatchObject({people_count:guests,unit_count:units,total_czk:expected-entry.admission});
    }
    if(entry.admission===500 && entry.nights===1 && !entry.people){
      const privateCost=db.prepare('SELECT purchase_total_czk FROM reservation_accommodation WHERE reservation_id=?').get(saved.id);
      expect(privateCost.purchase_total_czk).toBe(1422);
      expect(saved.accommodationSnapshot).not.toHaveProperty('purchaseTotalCzk');
      const publicOffer=await(await getPublicCurrentEvent(env,origin)).json();
      expect(publicOffer.accommodationOptions[0]).not.toHaveProperty('purchasePersonNightCzk');
      db.exec("UPDATE event_meals SET available=1 WHERE event_id='united-2027' AND day='2027-06-12' AND kind='dinner'");
      await page.route('https://api.e36united.cz/api/reservations/'+saved.id+'/meals',async route=>{
        const q=route.request();
        if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
        const resp=await reservationMeals(q.method()==='GET'?new Request(origin):request(q.postDataJSON()),env,auth.uid,saved.id,false,origin);
        await route.fulfill({status:resp.status,headers,body:await resp.text()});
      });
      await expect(page.locator('[data-payments-list] .payment-price-breakdown')).toContainText('Celková cena2 042 Kč');
      await expect(page.locator('[data-member-panel=payments] [data-member-meals]')).toHaveCount(0);
      const manage=page.locator('[data-booked-services] button');
      await expect(manage).toBeVisible();await expect(manage).toHaveText('Přidat stravování');expect((await manage.boundingBox()).height).toBeGreaterThanOrEqual(44);await manage.click();
      const dialog=page.getByRole('dialog',{name:'Stravování'});
      await expect(dialog.getByRole('button',{name:'Uložit stravování'})).toBeDisabled();
      await dialog.getByRole('button',{name:/Polopenze/}).click();
      await expect(dialog).toContainText('Strava 584 Kč');
      await dialog.getByRole('button',{name:/Plná penze/}).click();
      await expect(dialog).toContainText('Strava 912 Kč');
      await dialog.getByText('Vlastní výběr').click();
      for(const field of await dialog.getByRole('spinbutton').all())await expect(field).toHaveValue('2');
      await dialog.getByRole('spinbutton').nth(0).fill('0');
      await dialog.getByRole('spinbutton').nth(1).fill('0');
      await expect(dialog).toContainText('Strava 284 Kč');
      await dialog.getByRole('button',{name:'Zavřít'}).click();await manage.click();
      await dialog.getByText('Vlastní výběr').click();
      await expect(dialog.getByRole('spinbutton').nth(2)).toHaveValue('0');
      await dialog.getByRole('spinbutton').nth(2).fill('2');await dialog.getByRole('button',{name:'Uložit stravování'}).click();
      await expect(manage).toHaveText('Upravit stravování');
      await expect(page.locator('[data-booked-services]')).toContainText('Večeře');
      await page.goto('/member.html?section=payments');
      const bill=page.locator('[data-payments-list]');
      await expect(bill.locator('.payment-price-breakdown')).toContainText('Stravování284 Kč');
      await expect(bill.locator('.payment-price-breakdown')).toContainText('Celková cena2 326 Kč');
      await expect(page.locator('[data-member-panel=payments] [data-member-meals]')).toHaveCount(0);
      await page.goto('/member.html?section=reservation');
      await expect(manage).toHaveText('Upravit stravování');
      await manage.click();
      await expect(dialog.getByRole('spinbutton').nth(2)).toHaveValue('2');
      await expect(dialog).toContainText('Celkem 2 326 Kč');
      const drawer=adminPage.locator('[data-reservation-drawer] article[data-reservation-id="'+saved.id+'"]');
      await expect(drawer).toContainText('Nákup');
      await adminPage.route('https://api.e36united.cz/api/admin/reservations/'+saved.id+'/meals',async route=>{
        const q=route.request();
        if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
        const resp=await reservationMeals(q.method()==='GET'?new Request(origin):request(q.postDataJSON()),env,admin.uid,saved.id,true,origin);
        await route.fulfill({status:resp.status,headers,body:await resp.text()});
      });
      await adminPage.route('https://api.e36united.cz/api/admin/events/'+eventId+'/kitchen',async route=>{
        const resp=await kitchenMeals(env,eventId,origin);
        await route.fulfill({status:resp.status,headers,body:await resp.text()});
      });
      await drawer.getByRole('button',{name:'Součet pro kuchyň'}).click();await expect(drawer.locator('output')).toContainText('Večeře × 2');
      await drawer.getByRole('button',{name:'Upravit stravování'}).click();
      const adminDialog=adminPage.getByRole('dialog',{name:'Stravování'});
      await adminDialog.getByRole('spinbutton').nth(2).fill('1');
      const recorded=adminPage.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/meals'));
      await adminDialog.getByRole('button',{name:'Uložit stravování'}).click();expect((await recorded).status()).toBe(200);
      expect(db.prepare('SELECT amount_due_czk FROM reservations WHERE id=?').get(saved.id).amount_due_czk).toBe(2184);
    }
    if(entry.type==='full_weekend'&&!entry.without&&!entry.at){
      const change=await submitReservationRequest(request({type:'change',arrival:'Pátek',departure:'Sobota',quotedTotalCzk:1460,crew:2,accommodation:'Chatka',accommodationOptionId:'brick',accommodationUnits:2,showShine:'Ne',note:''},'POST'),env,auth,saved.id,origin);
      expect(change.status,await change.clone().text()).toBe(201);
      const decision=await reviewReservationRequest(request({decision:'approved'}),env,admin,saved.id,(await change.json()).request.id,origin);
      expect(decision.status,await decision.clone().text()).toBe(200);await verify({type:'friday_only',departure:'Sobota',nights:1},1460,'request_approved');
    }
  }finally{await adminPage.close();adminFixture.r.db.close();db.close()}
});

for(const mode of ['past','preliminary','open','closed','unavailable','unpublished'])test('public offer and calendars: '+mode,async({page})=>{
  const {env,db}=memberRuntime();
  try{
    const upcoming=mode!=='past',open=mode==='open'||mode==='past';
    env.clock=()=>new Date('2098-01-03T12:00:00Z');
    db.prepare("UPDATE events SET year=?,title='United Test',starts_on=?,ends_on=?,registration_status=?,is_current=?,admission_registered_czk=300 WHERE id='e'").run(upcoming?2099:2026,upcoming?'2099-07-03':'2026-06-19',upcoming?'2099-07-05':'2026-06-21',open?'open':'closed',mode==='unpublished'?0:1);
    db.prepare("INSERT INTO event_preliminary_settings(event_id,enabled,write_token) VALUES('e',?,'test')").run(mode==='preliminary'?1:0);
    await prepareE2ePage(page);
    await page.route('https://api.e36united.cz/api/events/current',async route=>{
      if(mode==='unavailable')return route.fulfill({status:503,headers,body:'{}'});
      const response=await getPublicCurrentEvent(env,origin);await route.fulfill({status:response.status,headers,body:await response.text()});
    });
    await page.goto('/index.html#planer');
    const enabled=mode==='preliminary'||mode==='open';
    if(enabled){
      await expect(page.locator('[data-planner]')).toBeVisible();
      await expect(page.locator('[data-next-event-date]')).toContainText('2099');
      await page.locator('[data-calendar-button]').click();
      const google=new URL(await page.locator('[data-google-calendar]').getAttribute('href'));
      expect(google.searchParams.get('dates')).toBe('20990703/20990706');
      const ics=decodeURIComponent((await page.locator('[data-event-ics]').getAttribute('href')).split(',').slice(1).join(','));
      expect(ics).toContain('DTSTART;VALUE=DATE:20990703');expect(ics).toContain('DTEND;VALUE=DATE:20990706');
      expect(ics).toContain('UID:e@e36united.cz');if(mode==='preliminary')await expect(page.locator('[data-planner]')).toContainText('Kapacitu ubytování tím nezískáš.');
    }else{
      await expect(page.locator('[data-event-notice]')).toContainText(mode==='closed'?'nejsou otevřené':'není k dispozici');
      await expect(page.locator('[data-planner-mail]')).toBeHidden();if(mode==='closed'){
        await page.locator('[data-calendar-button]').click();
        expect(new URL(await page.locator('[data-google-calendar]').getAttribute('href')).searchParams.get('dates')).toBe('20990703/20990706');
        await expect(page.locator('[data-event-ics]')).toHaveAttribute('href',/20990706/);
      }else await expect(page.locator('[data-calendar-button]')).toBeHidden();
      if(mode!=='closed')await expect(page.locator('[data-event-ics]')).not.toHaveAttribute('href',/.+/);await expect(page.locator('[data-planner-unavailable] a')).toBeVisible();
    }
    const existing=(await(await getCurrentReservation(env,{uid:'m'},origin,'r')).json()).reservation;expect(existing.id).toBe('r');
    const body={eventId:'e',arrival:'Pátek',departure:'Sobota',carId:'cn',accommodation:'Bez ubytování',crew:2,showShine:'Ne',quotedTotalCzk:300};
    const send=b=>putCurrentReservation(request(b),env,auth,origin);
    if(mode==='open'){
      expect((await send({...body,eventId:'old'})).status).toBe(409);
      expect((await send({...body,departure:null})).status).toBe(400);
      expect((await send({...body,quotedTotalCzk:0})).status).toBe(409);
      db.exec("UPDATE events SET registration_status='closed' WHERE id='e'");
    }
    expect((await send(body)).status).toBe(409);
    expect(db.prepare("SELECT count(*) n FROM reservations WHERE member_id='n'").get().n).toBe(0);
  }finally{db.close()}
});

test('footer contact survives navigation and reload, both organizer numbers can be dialled',async({page})=>{
  await prepareE2ePage(page);
  await page.goto('/galerie.html');
  await page.locator('footer a[href="index.html#kontakt"]').click();
  for(let pass=0;pass<2;pass++){
    if(pass)await page.reload();
    await expect(page).toHaveURL(/index\.html#kontakt$/);
    const contact=page.locator('#kontakt:target');
    await expect(contact).toHaveCount(1);await expect(page.locator('section#komunita')).toHaveCount(1);
    await expect(contact).toContainText('United Classic Cars, z.s.');
    await expect(contact.locator('a[href="tel:+420605561912"]')).toBeVisible();
    await expect(contact.locator('a[href="tel:+420774163000"]')).toBeVisible();
  }
});
