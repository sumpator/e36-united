import {putCurrentReservation,getCurrentReservation} from '../worker/domains/reservations/index.js';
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

const origin='https://test.invalid',event='united-2027',auth={uid:'driver',email:'driver@example.invalid',emailVerified:false};
const read=name=>readFileSync(new URL('../db/operations/united-2027-'+name+'.sql',import.meta.url),'utf8');

test('Published edition, bookings closed, calendars and two-night tariffs',async()=>{
 const {env,db}=memberRuntime();
 try{
  db.exec(read('tariffs'));
  db.exec(`INSERT INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,capacity_per_unit) VALUES
   ('united-2027-brick','united-2027','Brick fixture','cabin','limited',4),
   ('united-2027-apartment','united-2027','Hotel fixture','apartment','limited',5)`);
  db.exec(read('tariffs'));db.exec(read('publish-closed'));
  const published=(await(await getPublicCurrentEvent(env,origin)).json()).event;
  assert.equal(published.id,event);assert.equal(published.registrationOpen,false);assert.equal(published.preliminaryEnabled,false);
  const calendar=eventCalendar(published);
  assert.equal(new URL(calendar.google).searchParams.get('dates'),'20270611/20270614');
  assert.match(calendar.ics,/LOCATION:Zbraslavice/);assert.match(calendar.ics,/DTEND;VALUE=DATE:20270614/);
  for(const [type,people,sale,cost,bedding,tax] of [['brick',2,2902,2662,122,60],['apartment',1,6411,5851,61,30]]){
   const option=db.prepare('SELECT * FROM event_accommodation_options WHERE id=?').get(event+'-'+type);
   const p=calculateAccommodationPricing({},option,people,'full_weekend');
   assert.deepEqual([p.nights,p.totalCzk,p.beddingTotalCzk,p.cityTaxTotalCzk],[2,sale,bedding,tax]);
   assert.equal(calculateAccommodationPricing({},{...option,person_price_czk:option.purchase_person_night_czk},people,'full_weekend').totalCzk,cost);
  }
  for(const [type,price,cost] of [
   ['brick',[1436,1512,2268,3024],[1316,1392,2088,2784]],
   ['apartment',[3236,3312,3388,3464,4330],[2956,3032,3108,3184,3980]]
  ]){
   const option=db.prepare('SELECT * FROM event_accommodation_options WHERE id=?').get(event+'-'+type);
   for(const [i,sale] of price.entries()){
    assert.equal(calculateAccommodationPricing({},option,i+1,'friday_only').totalCzk,sale);
    assert.equal(calculateAccommodationPricing({},{...option,person_price_czk:option.purchase_person_night_czk},i+1,'friday_only').totalCzk,cost[i]);
   }
  }
  const multi=calculateAccommodationPricing({},db.prepare("SELECT * FROM event_accommodation_options WHERE id='united-2027-brick'").get(),5,'friday_only');
  assert.deepEqual(multi.unitGuests,[3,2]);assert.equal(multi.totalCzk,3780);
  assert.equal(db.prepare('SELECT count(*) n FROM event_meals WHERE available=1').get().n,0);
 }finally{db.close()}
});

test('Fresh member, cabin, real reservation, meals, payment ledger, kitchen and captured confirmation',async()=>{
 const runtime=memberRuntime();
 try{await exercise2027(runtime,auth,'a',async user=>({...user,emailVerified:true}))}finally{runtime.db.close()}
});

test('2027 allocation, actual stock, removed tent and approved prices survive config changes',async()=>{
 const {env,db}=memberRuntime();try{
 db.exec(read('tariffs'));db.exec(read('publish-closed'));
 db.exec("UPDATE events SET registration_status='open' WHERE id='united-2027'; INSERT INTO cars(id,member_id,model) VALUES('allocation-car','n','BMW'); INSERT INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,capacity_per_unit,units_total) VALUES('united-2027-brick','united-2027','Zděná chatka','cabin','limited',4,1),('old-tent','united-2027','Stan','tent','unlimited',2,0)");
 db.exec(read('tariffs'));
 for(const config of [{name:'Stan',kind:'tent',inventoryMode:'limited'},{name:'Zděná chatka',kind:'cabin',inventoryMode:'unlimited'}]){
  const rejected=await createAdminAccommodation(new Request(origin,{method:'POST',body:JSON.stringify({eventId:event,...config,capacityPerUnit:4})}),env,{uid:'a'},origin);
  assert.equal(rejected.status,400);
 }
 const auth={uid:'n'},req=b=>new Request(origin,{method:'PUT',body:JSON.stringify(b)}),payload={eventId:event,arrival:'Pátek',departure:'Sobota',crew:5,carId:'allocation-car',accommodation:'Chatka',accommodationOptionId:'united-2027-brick',accommodationUnits:5,showShine:'Ne',quotedTotalCzk:4280};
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
 assert.equal(current.amountDueCzk,4280);assert.deepEqual(current.accommodationSnapshot.unitGuests,[3,2]);
 const change=await submitReservationRequest(req({type:'change',arrival:'Pátek',departure:'Sobota',crew:5,accommodation:'Chatka',accommodationOptionId:'united-2027-brick',accommodationUnits:5,showShine:'Ne',note:'Updated note',quotedTotalCzk:4280}),env,auth,saved.id,origin);
 assert.equal(change.status,201,await change.clone().text());
 const id=(await change.json()).request.id;
 const review=await reviewReservationRequest(req({decision:'approved'}),env,{uid:'a'},saved.id,id,origin);
 assert.equal(review.status,200,await review.clone().text());
 assert.equal(db.prepare('SELECT amount_due_czk FROM reservations WHERE id=?').get(saved.id).amount_due_czk,4280);
 assert.equal(db.prepare('SELECT purchase_total_czk FROM reservation_accommodation WHERE reservation_id=?').get(saved.id).purchase_total_czk,snapshot.purchase_total_czk);
 const publicOffer=await(await getPublicCurrentEvent(env,origin)).json();assert.deepEqual(publicOffer.accommodationOptions.map(x=>x.kind),['cabin']);
 }finally{db.close()}
});
