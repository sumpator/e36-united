import {paintCodes} from '../../../mailing-intent.js';
import {memberProfileCompletion} from '../club/profile.js';
import {deriveMemberRating} from '../club/achievements.js';
import {reservationPayment} from '../reservations/payments.js';
import {projectOrder} from '../merch/model.js';

// Orders record portions, not the name of the preset or individual diners.
function mealFacts(row,hasMenu){
  if(!row||!['approved','pending'].includes(row.status))return {};
  let items;
  try{items=JSON.parse(row.meal_items)}catch{return {}}
  if(!Array.isArray(items)||items.some(i=>!['breakfast','lunch','dinner'].includes(i?.kind)||
    !Number.isSafeInteger(i.quantity)||i.quantity<0))return {};
  const kinds=new Set(items.filter(i=>i.quantity>0).map(i=>i.kind));
  if(!kinds.size)return hasMenu&&!row.meal_total_czk?{mealPlan:['none'],mealKind:[]}:{};
  const plans=['ordered'];
  if(kinds.has('breakfast')){
    if(kinds.has('dinner'))plans.push(kinds.has('lunch')?'full':'half');
    else if(kinds.size===1)plans.push('breakfast');
  }
  return {mealPlan:plans,mealKind:[...kinds]};
}
const parse=value=>value?JSON.parse(value):{};
const group=(rows,key)=>{const result=new Map();for(const row of rows){const id=row[key];if(!result.has(id))result.set(id,[]);result.get(id).push(row)}return result};
const yn=value=>value?'yes':'no';
// Bulk reads, never a request/query per contact. Fail honestly instead of evaluating a truncated universe.
export async function loadMailingSegmentFacts(env,contacts,{now=Date.now()}={}){
 const queries={members:'SELECT id,name,email,member_code,status,created_at,last_login_at,history_completed_at FROM members',events:'SELECT id,year,title,is_current,full_weekend_nights,saturday_only_nights,payment_deadline,payment_test_mode FROM events',reservations:'SELECT * FROM reservations',preliminaries:'SELECT * FROM preliminary_reservations',drafts:'SELECT * FROM member_planner_drafts',arrivals:'SELECT event_id,member_id,registered,arrived_at FROM event_arrivals',claims:'SELECT * FROM united_history_claims',attendance:'SELECT member_id,event_id,status FROM attendance',allocations:'SELECT * FROM reservation_accommodation',requests:"SELECT member_id,reservation_id,request_type FROM reservation_requests WHERE status='pending'",photos:"SELECT member_id,status,COUNT(*) n FROM gallery_submissions GROUP BY member_id,status",cars:'SELECT member_id,color,is_primary FROM cars',menus:'SELECT DISTINCT event_id FROM event_meals',points:'SELECT member_id,COALESCE(SUM(delta),0) available,COALESCE(SUM(CASE WHEN delta>0 THEN delta ELSE 0 END),0) lifetime FROM united_points_ledger GROUP BY member_id',orders:'SELECT * FROM merch_orders',entries:"SELECT event_id,member_id,presented_at FROM live_entries WHERE discipline='show_shine'",config:'SELECT data FROM merch_config WHERE id=1'};
 const keys=Object.keys(queries),results=await env.DB.batch(keys.map(k=>env.DB.prepare(queries[k]+' LIMIT 50001'))),data={};
 for(let i=0;i<keys.length;i++){const rows=results[i].results||[];if(rows.length>50000)throw Error('mailing_selection_capacity');data[keys[i]]=rows}
 const by={};for(const key of['reservations','preliminaries','drafts','arrivals','claims','attendance','requests','photos','cars','points','orders','entries'])by[key]=group(data[key],'member_id');
 const members=new Map(data.members.map(m=>[m.id,m])),allocations=group(data.allocations,'reservation_id'),config=parse(data.config[0]?.data),threshold=Number.isSafeInteger(config.rewardThreshold)&&config.rewardThreshold>0?config.rewardThreshold:null;
 return contacts.map(contact=>{
  const id=contact.memberId,m=members.get(id),rows=key=>by[key].get(id)||[],photos=rows('photos'),photoCount=status=>Number(photos.find(p=>p.status===status)?.n||0),approvedPhotoCount=photoCount('approved'),carCount=rows('cars').length,profile=memberProfileCompletion(m,{carCount,approvedPhotoCount}),score=rows('points')[0]||{available:0,lifetime:0};
  const garage=rows('cars');
  const orderRows=rows('orders').map(row=>projectOrder(row,now));
  const facts={contactKind:m?'member':contact.legacyOnly?'historical':null,accountStatus:m?.status??null,createdAt:m?.created_at??null,lastLoginAt:m?.last_login_at??null,identity:[contact.name,contact.nickname,contact.email].join(' '),tag:contact.tags||[],consent:contact.mailingConsent.status,suppression:contact.suppressionStatus,deliverability:contact.deliverabilityStatus};
  if(m)Object.assign(facts,{points:Math.max(0,Number(score.available)),pointsMissing:threshold===null?null:Math.max(0,threshold-Number(score.available)),discount:threshold===null?null:Number(score.available)>=threshold?'unlocked':'locked',rating:deriveMemberRating(score.lifetime).key,verifiedCount:contact.participationCount,historyReviewed:yn(profile.historyReviewed),profileComplete:yn(profile.complete),missingProfile:[...['requiredFields','historyReviewed','hasCar'].filter(k=>!profile[k]),...(approvedPhotoCount<5?['approvedPhotos']:[])],approvedPhotos:approvedPhotoCount,pendingPhotos:photoCount('pending'),hasCar:yn(carCount>0),carColor:garage.flatMap(c=>paintCodes(c.color)),primaryCarColor:garage.filter(c=>c.is_primary===1).flatMap(c=>paintCodes(c.color)),hasOrder:yn(orderRows.length>0)});
  const verifiedIds=new Set([...rows('claims').filter(c=>c.attendance_status==='approved'),...rows('attendance').filter(a=>['verified','approved'].includes(a.status))].map(r=>r.event_id));
  const firstYear=Math.min(...data.events.filter(e=>verifiedIds.has(e.id)).map(e=>e.year));
  const events=data.events.map(event=>{
   if(!m)return{eventId:event.id}; // A historical contact source alone proves neither arrival nor absence.
   const r=rows('reservations').find(r=>r.event_id===event.id),p=rows('preliminaries').find(p=>p.event_id===event.id),d=rows('drafts').find(d=>d.event_id===event.id&&Date.parse(d.expires_at)>now),h=rows('claims').find(h=>h.event_id===event.id),arrived=rows('arrivals').filter(a=>a.event_id===event.id&&a.arrived_at),pending=rows('requests').filter(q=>q.reservation_id===r?.id),allocation=r?allocations.get(r.id)||[]:[],preferences=r||parse(p?.status==='active'?p.preferences_json:d?.payload_json),activeReservation=r&&['pending','approved'].includes(r.status),pay=r?.status==='approved'&&r.amount_due_czk!==null?reservationPayment({...r,payment_deadline:r.payment_due_at||event.payment_deadline}):null;
   const accommodation=allocation.length?'yes':preferences.accommodation===undefined||preferences.accommodation===null||preferences.accommodation===''?'unknown':/^(Bez ubytování|none)$/i.test(preferences.accommodation)?'no':'yes';
   const nights=allocation[0]?.nights??((preferences.attendance_type||preferences.attendanceType)==='friday_only'?1:preferences.attendance_type==='full_weekend'||preferences.attendanceType==='full_weekend'?event.full_weekend_nights:preferences.attendance_type==='saturday_only'||preferences.attendanceType==='saturday_only'?event.saturday_only_nights:preferences.attendance_type==='day_visit'||preferences.attendanceType==='day_visit'?0:null);
   const payment=pay?[...(pay.remainingCzk>0?['due',pay.amountPaidCzk>0?'underpaid':'unpaid']:pay.overpaymentCzk>0?['overpaid']:['settled']),...(pay.overdue?['overdue']:[])]:['unknown'];
   const showShine=[...(r?.show_shine==='Ano'&&activeReservation?['registered']:[]),...(h?.sns_status==='approved'&&h.sns_competed?['verified']:[]),...(h?.sns_status==='pending'?['pending']:[]),...(rows('entries').some(e=>e.event_id===event.id&&e.presented_at)?['presented']:[]),...(h?.sns_status==='approved'&&(h.sns_placement||h.sns_best_of_best||h.sns_best_exhaust)?['awarded']:[])];
   const stale=p?.status==='active'?p:r?.status==='draft'?r:d;
   return{eventId:event.id,...mealFacts(r,data.menus.some(m=>m.event_id===event.id)),presence:[...(arrived.length?['arrived']:['not_arrived']),...(arrived.some(a=>a.registered)?['registered_arrived']:[]),...(arrived.some(a=>!a.registered)?['unregistered_arrived']:[]),...(activeReservation&&!arrived.length?['registered_waiting']:[])],verifiedAttendance:verifiedIds.has(event.id),historicalAttendance:verifiedIds.has(event.id)?'approved':h?.attendance_status||'not_claimed',participation:verifiedIds.has(event.id)?event.year===firstYear?'first':'returning':null,reservationStatus:r?.status||'none',preliminary:p?.status||'none',serverDraft:yn(!!d),staleDays:stale?Math.max(0,Math.floor((now-Date.parse(stale.updated_at))/86400000)):null,request:pending.length?pending.map(q=>q.request_type):['none'],attendanceType:preferences.attendance_type||preferences.attendanceType||null,arrivalDay:preferences.arrival||null,nights,accommodation,accommodationKind:allocation.length?allocation.map(a=>a.kind):event.id==='united-2027'&&preferences.accommodation==='Stan'?['tent']:accommodation==='no'?['none']:[],payment,remaining:pay?.remainingCzk??null,paymentMode:event.payment_test_mode===1?'test':'live',showShine,placement:h?.sns_status==='approved'&&h.sns_placement?String(h.sns_placement):null,award:h?.sns_status==='approved'?[...(h.sns_best_of_best?['best_of_best']:[]),...(h.sns_best_exhaust?['best_exhaust']:[])]:[]};
  });
  const orders=orderRows.map(o=>({product:o.snapshot.lines.map(l=>l.productId),variant:o.snapshot.lines.map(l=>l.variantId),orderStatus:o.state.status,orderPayment:o.payment.status,shipping:o.snapshot.shipping,orderRequest:o.state.requests.filter(r=>!r.resolved).map(r=>r.kind),orderCreated:o.createdAt}));
  return{...contact,audience:{member:facts,events,orders}};
 });
}
