import {json} from '../../http/responses.js';
import {storedStay} from '../../../event-stay.js';

const key = item => item.day+'/'+item.kind;


export async function reservationMeals(request, env, uid, id, admin, origin) {
  const fail=(status,message)=>json({ok:false,message},status,origin);
  const row=await env.DB.prepare(`SELECT r.*,e.starts_on,e.ends_on FROM reservations r
    JOIN events e ON e.id=r.event_id WHERE r.id=? AND (?=1 OR r.member_id=?)`).bind(id,Number(admin),uid).first();
  if(!row || row.event_id!=='united-2027')return fail(404,'Rezervace nebyla nalezena.');
  if(row.status!=='approved')return fail(409,'Stravování lze upravit u schválené rezervace.');
  const items=JSON.parse(row.meal_items), stay=storedStay(row.attendance_type);
  const now=(env.clock?.()||new Date()).toISOString();
  const menu=(await env.DB.prepare('SELECT * FROM event_meals WHERE event_id=? ORDER BY day, CASE kind WHEN \'breakfast\' THEN 1 WHEN \'lunch\' THEN 2 ELSE 3 END').bind(row.event_id).all()).results;
  const offered=menu.filter(slot=>{
    if(!stay || row.ends_on<now.slice(0,10) || !slot.available || (slot.closes_at && slot.closes_at<=now))return false;
    const weekday=new Date(slot.day+'T12:00:00Z').getUTCDay();
    if(slot.day<row.starts_on || slot.day>row.ends_on)return false;

    return !(weekday===5 && stay.attendanceType==='saturday_only' || weekday===0 && stay.attendanceType==='friday_only');
  });
  const result={items,dayVisit:stay?.attendanceType==='day_visit',revision:row.meal_revision,crew:row.crew,amountDue:row.amount_due_czk,paid:row.amount_paid_czk,mealTotal:row.meal_total_czk,
    menu:offered.map(s=>({day:s.day,kind:s.kind,price:s.price_czk}))};
  if(request.method==='GET')return json({ok:true,...result},200,origin);
  const body=await request.json().catch(()=>null);
  if(!body || !Array.isArray(body.items) || body.items.length>menu.length || !Number.isSafeInteger(body.revision))return fail(400,'Neplatná objednávka.');
  if(row.meal_revision!==body.revision)return fail(409,'Objednávka se mezitím změnila. Otevři ji znovu.');
  const quantities=new Map();
  for(const item of body.items){
    if(!item || !offered.some(s=>key(s)===key(item)) || quantities.has(key(item)) || !Number.isInteger(item.quantity) || item.quantity<0 || item.quantity>row.crew)return fail(400,'Zkontroluj dostupnost jídla a počet porcí.');
    quantities.set(key(item),item.quantity);
  }
  // Existing orders for closed slots keep their booked price and quantity.
  const next=items.filter(i=>!offered.some(s=>key(s)===key(i)));
  for(const slot of offered){
    const quantity=quantities.get(key(slot))||0;
    if(quantity)next.push({day:slot.day,kind:slot.kind,quantity,price:slot.price_czk});
  }
  if(result.dayVisit && new Set(next.map(i=>i.day)).size>1)return fail(400,'Pro jednodenní návštěvu vyber jídla jen v jednom dni.');
  const total=next.reduce((sum,i)=>sum+i.price*i.quantity,0), delta=total-row.meal_total_czk;
  if(body.total!==total)return fail(409,'Cena stravování se změnila. Zkontroluj nový součet.');
  if(JSON.stringify(next)===row.meal_items)return json({ok:true,...result},200,origin);
  const changes=await env.DB.batch([
    env.DB.prepare(`UPDATE reservations SET meal_items=?,meal_total_czk=?,meal_revision=meal_revision+1,
      amount_due_czk=amount_due_czk+?,payment_status=CASE WHEN amount_paid_czk>amount_due_czk+? THEN 'overpaid'
      WHEN amount_paid_czk=amount_due_czk+? THEN 'paid' WHEN amount_paid_czk>0 THEN 'underpaid' ELSE 'unpaid' END,
      paid_at=CASE WHEN amount_paid_czk>=amount_due_czk+? AND amount_paid_czk>0 THEN COALESCE(paid_at,CURRENT_TIMESTAMP) ELSE NULL END,
      updated_at=CURRENT_TIMESTAMP WHERE id=? AND member_id=? AND status='approved' AND meal_revision=? AND attendance_type=? AND crew=?
      AND NOT EXISTS(SELECT 1 FROM event_arrivals WHERE reservation_id=reservations.id AND arrived_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM reservation_requests WHERE reservation_id=? AND status='pending')
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN event_meals m ON m.event_id=? AND m.day=json_extract(j.value,'$.day')
        AND m.kind=json_extract(j.value,'$.kind') WHERE m.available IS NOT 1 OR m.price_czk IS NOT json_extract(j.value,'$.price') OR m.closes_at<=?)`)
      .bind(JSON.stringify(next),total,delta,delta,delta,delta,id,row.member_id,row.meal_revision,row.attendance_type,row.crew,id,JSON.stringify(result.menu),row.event_id,now),
    env.DB.prepare(`INSERT INTO admin_actions(id,admin_member_id,action_type,entity_type,entity_id,old_state_json,new_state_json,note)
      SELECT ?,?,'reservation_meals','reservation',?,?,?,? WHERE changes()=1`).bind(crypto.randomUUID(),uid,id,row.meal_items,JSON.stringify(next),admin?'Úprava pořadatelem':'Úprava členem')
  ]);
  if(!changes[0].meta.changes)return fail(409,'Rezervace nebo nabídka se změnila. Obnov detail.');
  return json({ok:true,...result,items:next,mealTotal:total,amountDue:row.amount_due_czk+delta,revision:row.meal_revision+1},200,origin);
}

export async function kitchenMeals(env,eventId,origin){
  const rows=(await env.DB.prepare(`SELECT json_extract(j.value,'$.day') day,json_extract(j.value,'$.kind') kind,
    SUM(json_extract(j.value,'$.quantity')) quantity,group_concat(r.id) reservations
    FROM reservations r,json_each(r.meal_items) j WHERE r.event_id=? AND r.status='approved'
    GROUP BY day,kind ORDER BY day,kind`).bind(eventId).all()).results;
  return json({ok:true,rows},200,origin);
}

export async function mealSettings(request,env,eventId,origin){
  const menu=(await env.DB.prepare('SELECT day,kind,available,price_czk,closes_at FROM event_meals WHERE event_id=? ORDER BY day,kind').bind(eventId).all()).results;
  if(request.method==='GET')return json({ok:true,menu},200,origin);
  const body=await request.json().catch(()=>null);
  const current=menu.find(s=>s.day===body?.day && s.kind===body.kind);
  if(!current || typeof body.available!=='boolean' || !Number.isSafeInteger(body.price) || body.price<0 || body.price>10000 ||
    (body.closesAt!==null && (!Number.isFinite(Date.parse(body.closesAt)) || new Date(body.closesAt).toISOString()!==body.closesAt)))
    return json({ok:false,message:'Zkontroluj cenu a termín uzávěrky.'},400,origin);
  const old=body.previous;
  if(!old || current.price_czk!==old.price_czk || current.available!==old.available || current.closes_at!==old.closes_at)
    return json({ok:false,message:'Nabídka se změnila. Obnov nastavení.'},409,origin);
  const result=await env.DB.prepare(`UPDATE event_meals SET available=?,price_czk=?,closes_at=? WHERE event_id=? AND day=? AND kind=?
    AND available=? AND price_czk=? AND closes_at IS ? AND (price_czk=? OR NOT EXISTS(
      SELECT 1 FROM reservations r,json_each(r.meal_items) j WHERE r.event_id=event_meals.event_id AND r.status='approved'
       AND json_extract(j.value,'$.day')=event_meals.day AND json_extract(j.value,'$.kind')=event_meals.kind))`)
    .bind(Number(body.available),body.price,body.closesAt,eventId,body.day,body.kind,old.available,old.price_czk,old.closes_at,body.price).run();
  if(!result.meta.changes)return json({ok:false,message:'Nabídka se změnila nebo už má objednané porce za původní cenu.'},409,origin);
  return json({ok:true},200,origin);
}
