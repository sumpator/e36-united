import {getAdminSummary} from '../worker/admin/summary.js';
import {putPreliminaryReservation} from '../worker/domains/reservations/preliminary.js';
import {putCurrentReservation,getCurrentReservation,getAdminReservations} from '../worker/domains/reservations/index.js';
import {patchAdminReservation,createAdminAccommodation} from '../worker/domains.js';
import {submitReservationRequest,reviewReservationRequest} from '../worker/domains/reservations/requests.js';
import {exercise2027} from './helpers/united-2027-journey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {memberRuntime} from './helpers/admin-member-runtime.mjs';
import {getPublicCurrentEvent} from '../worker/domains.js';
import {calculateAccommodationPricing} from '../worker/domains/reservations/pricing.js';
import {eventCalendar} from '../public-event-presentation.js';
import {reservationMeals} from '../worker/domains/reservations/meals.js';
import {transactionalContent} from '../worker/domains/mailing/transactional.js';

const origin='https://test.invalid',event='united-2027',auth={uid:'driver',email:'driver@example.invalid',emailVerified:false};
const read=name=>readFileSync(new URL('../db/operations/united-2027-'+name+'.sql',import.meta.url),'utf8');

test('Published edition, bookings closed, calendars and two-night tariffs',async()=>{
 const {env,db}=memberRuntime();
 try{
  db.exec(read('tariffs'));
  db.exec(`INSERT OR IGNORE INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,capacity_per_unit) VALUES
   ('united-2027-brick','united-2027','Brick fixture','cabin','limited',4),
   ('united-2027-apartment','united-2027','Hotel fixture','apartment','limited',5)`);
  db.exec(read('tariffs'));db.exec(read('publish-closed'));
  const published=(await(await getPublicCurrentEvent(env,origin)).json()).event;
  assert.equal(published.id,event);assert.equal(published.registrationOpen,false);assert.equal(published.preliminaryEnabled,false);
  const calendar=eventCalendar(published);
  assert.equal(new URL(calendar.google).searchParams.get('dates'),'20270611/20270614');
  assert.match(calendar.ics,/LOCATION:Zbraslavice/);assert.match(calendar.ics,/DTEND;VALUE=DATE:20270614/);
  for(const [type,people,sale,cost,bedding,tax] of [['brick',2,2932,2692,122,90],['apartment',1,6426,5866,61,45]]){
   const option=db.prepare('SELECT * FROM event_accommodation_options WHERE id=?').get(event+'-'+type);
   const p=calculateAccommodationPricing({},option,people,'full_weekend');
   assert.deepEqual([p.nights,p.totalCzk,p.beddingTotalCzk,p.cityTaxTotalCzk],[2,sale,bedding,tax]);
   assert.equal(calculateAccommodationPricing({},{...option,person_price_czk:option.purchase_person_night_czk},people,'full_weekend').totalCzk,cost);
  }
  for(const [type,price,cost] of [
   ['brick',[1451,1542,2313,3084],[1331,1422,2133,2844]],
   ['apartment',[3251,3342,3433,3524,4405],[2971,3062,3153,3244,4055]]
  ]){
   const option=db.prepare('SELECT * FROM event_accommodation_options WHERE id=?').get(event+'-'+type);
   for(const [i,sale] of price.entries()){
    assert.equal(calculateAccommodationPricing({},option,i+1,'friday_only').totalCzk,sale);
    assert.equal(calculateAccommodationPricing({},{...option,person_price_czk:option.purchase_person_night_czk},i+1,'friday_only').totalCzk,cost[i]);
   }
  }
  const multi=calculateAccommodationPricing({},db.prepare("SELECT * FROM event_accommodation_options WHERE id='united-2027-brick'").get(),5,'friday_only');
  assert.deepEqual(multi.unitGuests,[3,2]);assert.equal(multi.totalCzk,3855);
  assert.equal(db.prepare('SELECT count(*) n FROM event_meals WHERE available=1').get().n,4);
 }finally{db.close()}
});

test('Approved operational settings: stock, inclusive days, Prague meal cutoff and fixed confirmation deadline',async()=>{
 const {env,db}=memberRuntime();try{
  db.exec(read('tariffs'));db.exec(read('publish-closed'));
  assert.deepEqual(db.prepare("SELECT kind,units_total,capacity_per_unit,city_tax_basis FROM event_accommodation_options WHERE event_id='united-2027' ORDER BY kind").all().map(r=>Object.values(r)),[
   ['apartment',5,5,'calendar_day'],['cabin',20,4,'calendar_day']]);
  assert.deepEqual(db.prepare("SELECT day,kind FROM event_meals WHERE available=1 ORDER BY day,kind").all().map(r=>Object.values(r)),[
   ['2027-06-12','breakfast'],['2027-06-12','dinner'],['2027-06-12','lunch'],['2027-06-13','breakfast']]);
  const cabin=db.prepare("SELECT * FROM event_accommodation_options WHERE id='united-2027-brick'").get();
  // Independent conditional check of the superseded per-night assumption.
  assert.equal(calculateAccommodationPricing({},{...cabin,city_tax_basis:'night'},2,'full_weekend').totalCzk,2902);
  env.clock=()=>new Date('2027-01-31T23:00:00Z'); // 1 February in Prague
  db.exec("UPDATE events SET registration_status='open' WHERE id='united-2027'");
  const req=body=>new Request(origin,{method:'PUT',body:JSON.stringify(body)});
  const response=await putCurrentReservation(req({eventId:event,arrival:'Pátek',departure:'Neděle',crew:2,carId:'cn',accommodation:'Chatka',accommodationOptionId:cabin.id,accommodationUnits:2,showShine:'Ne',quotedTotalCzk:3532}),env,{uid:'n'},origin);
  assert.equal(response.status,200,await response.clone().text());const id=(await response.json()).reservation.id;
  assert.equal(db.prepare('SELECT payment_due_at FROM reservations WHERE id=?').get(id).payment_due_at,null);
  const approve=body=>patchAdminReservation(req(body),env,{uid:'a'},id,origin);
  assert.equal((await approve({status:'approved'})).status,200);
  const current=async()=>(await(await getCurrentReservation(env,{uid:'n'},origin,id)).json()).reservation;
  assert.equal((await current()).payment.deadline,'2027-02-15');
  assert.match((await current()).payment.spayd,/DT:20270215/);
  db.exec("UPDATE events SET payment_due_days=30 WHERE id='united-2027'");
  env.clock=()=>new Date('2027-05-31T21:59:59.999Z');
  await approve({reviewNote:'Unchanged agreed deadline'});
  const mealReq=(body,admin=false)=>reservationMeals(body?req(body):new Request(origin),env,admin?'a':'n',id,admin,origin);
  assert.equal((await(await mealReq()).json()).menu.length,4);
  assert.equal((await mealReq({revision:0,total:142,items:[{day:'2027-06-12',kind:'dinner',quantity:1}]})).status,200);
  assert.equal((await current()).payment.deadline,'2027-02-15');
  const admin=(await(await getAdminReservations(env,new URL(origin+'/?eventId='+event),origin)).json()).reservations.find(r=>r.id===id);
  assert.equal(admin.payment.deadline,'2027-02-15');
  const outbox=db.prepare("SELECT * FROM email_outbox WHERE reservation_id=? AND template_key='reservation_approved'").get(id);
  const trial=await transactionalContent(env,outbox);
  assert.match(trial.next,/neplať/);
  assert.equal(trial.facts.some(([key])=>key==='Účet'||key==='Variabilní symbol'),false);
  db.exec("UPDATE events SET payment_test_mode=0 WHERE id='united-2027'");
  const live=await transactionalContent(env,outbox);
  assert.ok(live.facts.some(([k,v])=>k==='Splatnost'&&v==='15. února 2027'));
  assert.ok(live.facts.some(([k,v])=>k==='Variabilní symbol'&&v===(live.reference)));
  assert.equal((await current()).payment.testMode,false);
  assert.equal((await current()).payment.deadline,'2027-02-15');
  env.clock=()=>new Date('2027-05-31T22:00:00.000Z'); // 1 June in Prague
  assert.equal((await(await mealReq()).json()).menu.length,0);
  for(const admin of [false,true])assert.equal((await mealReq({revision:1,total:284,items:[{day:'2027-06-12',kind:'dinner',quantity:2}]},admin)).status,400);
  assert.equal((await current()).mealTotalCzk,142);
 }finally{db.close()}
});

test('Fresh member, cabin, real reservation, meals, payment ledger, kitchen and captured confirmation',async()=>{
 const runtime=memberRuntime();
 try{await exercise2027(runtime,auth,'a',async user=>({...user,emailVerified:true}))}finally{runtime.db.close()}
});

test('2027 allocation, actual stock, removed tent and approved prices survive config changes',async()=>{
 const {env,db}=memberRuntime();try{
 db.exec(read('tariffs'));db.exec(read('publish-closed'));
 db.exec("UPDATE events SET registration_status='open' WHERE id='united-2027'; INSERT INTO cars(id,member_id,model) VALUES('allocation-car','n','BMW'); INSERT OR IGNORE INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,capacity_per_unit,units_total) VALUES('united-2027-brick','united-2027','Zděná chatka','cabin','limited',4,1),('old-tent','united-2027','Stan','tent','unlimited',2,0)");
 db.exec(read('tariffs'));db.exec("UPDATE event_accommodation_options SET units_total=1 WHERE id='united-2027-brick'");
 for(const config of [{name:'Stan',kind:'tent',inventoryMode:'limited'},{name:'Zděná chatka',kind:'cabin',inventoryMode:'unlimited'}]){
  const rejected=await createAdminAccommodation(new Request(origin,{method:'POST',body:JSON.stringify({eventId:event,...config,capacityPerUnit:4})}),env,{uid:'a'},origin);
  assert.equal(rejected.status,400);
 }
 const auth={uid:'n'},req=b=>new Request(origin,{method:'PUT',body:JSON.stringify(b)}),payload={eventId:event,arrival:'Pátek',departure:'Sobota',crew:5,carId:'allocation-car',accommodation:'Chatka',accommodationOptionId:'united-2027-brick',accommodationUnits:5,showShine:'Ne',quotedTotalCzk:4355};
 assert.equal((await putCurrentReservation(req({...payload,accommodation:'Stan',accommodationOptionId:'old-tent',quotedTotalCzk:500}),env,auth,origin)).status,409);
 assert.equal((await putCurrentReservation(req(payload),env,auth,origin)).status,409);
 assert.equal(db.prepare("SELECT count(*) n FROM reservations WHERE event_id='united-2027'").get().n,0);
 db.exec("UPDATE event_accommodation_options SET units_total=2 WHERE id='united-2027-brick'");
 const response=await putCurrentReservation(req(payload),env,auth,origin);assert.equal(response.status,200,await response.clone().text());
 const saved=(await response.json()).reservation;assert.deepEqual(saved.accommodationSnapshot.unitGuests,[3,2]);
 assert.equal((await patchAdminReservation(new Request(origin,{method:'PATCH',body:JSON.stringify({status:'approved'})}),env,{uid:'a'},saved.id,origin)).status,200);
 const snapshot=db.prepare('SELECT * FROM reservation_accommodation WHERE reservation_id=?').get(saved.id);
 db.exec("UPDATE event_accommodation_options SET person_price_czk=999,purchase_person_night_czk=950 WHERE id='united-2027-brick'");
 const current=(await(await getCurrentReservation(env,auth,origin,saved.id)).json()).reservation;
 assert.equal(current.amountDueCzk,4355);assert.deepEqual(current.accommodationSnapshot.unitGuests,[3,2]);
 const change=await submitReservationRequest(req({type:'change',arrival:'Pátek',departure:'Sobota',crew:5,accommodation:'Chatka',accommodationOptionId:'united-2027-brick',accommodationUnits:5,showShine:'Ne',note:'Updated note',quotedTotalCzk:4355}),env,auth,saved.id,origin);
 assert.equal(change.status,201,await change.clone().text());
 const id=(await change.json()).request.id;
 const review=await reviewReservationRequest(req({decision:'approved'}),env,{uid:'a'},saved.id,id,origin);
 assert.equal(review.status,200,await review.clone().text());
 assert.equal(db.prepare('SELECT amount_due_czk FROM reservations WHERE id=?').get(saved.id).amount_due_czk,4355);
 assert.equal(db.prepare('SELECT purchase_total_czk FROM reservation_accommodation WHERE reservation_id=?').get(saved.id).purchase_total_czk,snapshot.purchase_total_czk);
 const publicOffer=await(await getPublicCurrentEvent(env,origin)).json();assert.deepEqual(publicOffer.accommodationOptions.map(x=>x.kind),['apartment','cabin']);
 }finally{db.close()}
});

test('2027 tracks tents separately across plans, reservations, approval and changes without allocating lodging',async()=>{
 const {env,db}=memberRuntime();
 try{
  db.exec(read('tariffs'));db.exec(read('publish-closed'));
  db.exec("INSERT INTO cars(id,member_id,model) VALUES('tent-car','n','BMW'); INSERT OR REPLACE INTO event_preliminary_settings(event_id,enabled,write_token) VALUES('united-2027',1,'test')");
  const member={uid:'n'},admin={uid:'a'},req=b=>new Request(origin,{method:'PUT',body:JSON.stringify(b)});
  const choice={eventId:event,arrival:'Pátek',departure:'Sobota',crew:2,carId:'tent-car',accommodation:'Stan',accommodationOptionId:null,accommodationUnits:0,showShine:'Ne',note:'Vlastní poznámka'};
  const plan=await putPreliminaryReservation(req({...choice,revision:0}),env,member,origin);
  assert.equal(plan.status,200,await plan.clone().text());
  const draft=(await plan.json()).preliminary;
  assert.equal(draft.preferences.accommodation,'Stan');
  db.exec("UPDATE events SET registration_status='open' WHERE id='united-2027'");
  const payload={...choice,preliminaryId:draft.id,preliminaryRevision:draft.revision,quotedTotalCzk:500};
  const submitted=await putCurrentReservation(req(payload),env,member,origin);
  assert.equal(submitted.status,200,await submitted.clone().text());
  const saved=(await submitted.json()).reservation;
  async function check(tent){
   const summary=await(await getAdminSummary(env,new URL(origin+'/?eventId='+event),origin)).json();
   const a=summary.overview.accommodation;
   assert.equal(a.tentRegistrations,tent?1:0);
   assert.equal(a.none,tent?0:1);
   assert.equal(a.units+a.pendingUnits+a.legacyUnclassified,0);
   const item=db.prepare('SELECT * FROM reservations WHERE id=?').get(saved.id);
   assert.equal(item.accommodation,tent?'Stan':'Bez ubytování');
   assert.equal(item.note,choice.note);
   assert.equal(item.accommodation_units,0);
   assert.equal(item.amount_due_czk,500);
   assert.equal(db.prepare('SELECT count(*) n FROM reservation_accommodation WHERE reservation_id=?').get(saved.id).n,0);
  }
  await check(true);
  assert.equal((await patchAdminReservation(new Request(origin,{method:'PATCH',body:JSON.stringify({status:'approved'})}),env,admin,saved.id,origin)).status,200);
  await check(true);
  for(const accommodation of ['Bez ubytování','Stan']){
   const {eventId,carId,...fields}=choice;
   const change=await submitReservationRequest(req({...fields,type:'change',accommodation,quotedTotalCzk:500}),env,member,saved.id,origin);
   assert.equal(change.status,201,await change.clone().text());
   const review=await reviewReservationRequest(req({decision:'approved'}),env,admin,saved.id,(await change.json()).request.id,origin);
   assert.equal(review.status,200,await review.clone().text());
   await check(accommodation==='Stan');
  }
 }finally{db.close()}
});
