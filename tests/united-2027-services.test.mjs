import {exercise2027} from './helpers/united-2027-journey.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {memberRuntime} from './helpers/admin-member-runtime.mjs';
import {getPublicCurrentEvent} from '../worker/domains.js';
import {calculateAccommodationPricing,ambiguousOccupancy} from '../worker/domains/reservations/pricing.js';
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
  for(const [type,people,sale,cost,bedding,tax] of [['brick',2,2822,2662,122,60],['apartment',1,6171,5851,61,30]]){
   const option=db.prepare('SELECT * FROM event_accommodation_options WHERE id=?').get(event+'-'+type);
   const p=calculateAccommodationPricing({},option,people,'full_weekend');
   assert.deepEqual([p.nights,p.totalCzk,p.beddingTotalCzk,p.cityTaxTotalCzk],[2,sale,bedding,tax]);
   assert.equal(calculateAccommodationPricing({},{...option,person_price_czk:option.purchase_person_night_czk},people,'full_weekend').totalCzk,cost);
  }
  for(const [type,price,cost] of [
   ['brick',[1396,1472,2208,2944],[1316,1392,2088,2784]],
   ['apartment',[3116,3192,3268,3344,4180],[2956,3032,3108,3184,3980]]
  ]){
   const option=db.prepare('SELECT * FROM event_accommodation_options WHERE id=?').get(event+'-'+type);
   for(const [i,sale] of price.entries()){
    assert.equal(calculateAccommodationPricing({},option,i+1,'friday_only').totalCzk,sale);
    assert.equal(calculateAccommodationPricing({},{...option,person_price_czk:option.purchase_person_night_czk},i+1,'friday_only').totalCzk,cost[i]);
   }
  }
  assert.equal(ambiguousOccupancy({capacity_per_unit:4,nightly_min_people:2},5),true);
  assert.equal(db.prepare('SELECT count(*) n FROM event_meals WHERE available=1').get().n,0);
 }finally{db.close()}
});

test('Fresh member, tent, real reservation, meals, payment ledger, kitchen and captured confirmation',async()=>{
 const runtime=memberRuntime();
 try{await exercise2027(runtime,auth,'a',async user=>({...user,emailVerified:true}))}finally{runtime.db.close()}
});
