import {cleanDrill} from '../../admin/destinations.js';
// SQL counterparts of the existing Admin list filters. Values are always bound.
export const PAYMENT_STATE_SQL="CASE WHEN r.amount_paid_czk>r.amount_due_czk THEN 'overpaid' WHEN r.amount_paid_czk=r.amount_due_czk THEN CASE WHEN r.amount_due_czk=0 THEN 'not_required' ELSE 'paid' END WHEN r.amount_paid_czk>0 THEN 'underpaid' ELSE 'unpaid' END";
export const OVERDUE_SQL="(r.status='approved' AND r.amount_due_czk>r.amount_paid_czk AND julianday(CASE WHEN length(COALESCE(r.payment_due_at,e.payment_deadline))=10 THEN COALESCE(r.payment_due_at,e.payment_deadline)||'T23:59:59Z' ELSE COALESCE(r.payment_due_at,e.payment_deadline) END)<julianday('now'))";
export function reservationFilterSql(filter,payments=false){
 const pay=PAYMENT_STATE_SQL,attention=`(${OVERDUE_SQL} OR r.amount_paid_czk>r.amount_due_czk)`;
 const pendingRequest="EXISTS(SELECT 1 FROM reservation_requests pending_request WHERE pending_request.reservation_id=r.id AND pending_request.status='pending' AND (r.status='approved' OR (r.status='pending' AND pending_request.request_type='cancellation')))";
 if(filter==='all')return '1';
 if(filter==='action'||filter==='attention')return payments?attention:`(r.status='pending' OR ${attention})`;
 if(filter==='approvals')return `(r.status='pending' OR ${pendingRequest})`;
 if(filter==='active')return `(r.status='approved' AND (${pay}) IN ('unpaid','underpaid'))`;
 if(filter==='complete')return `(r.status='approved' AND (${pay}) IN ('paid','not_required'))`;
 if(filter==='payment'||filter==='unpaid')return `(r.status='approved' AND (${pay})='unpaid')`;
 if(filter==='underpaid')return `(r.status='approved' AND (${pay})='underpaid')`;
 if(['paid','overpaid','not_required'].includes(filter))return `(${pay})='${filter}'`;
 if(['pending','approved','rejected','cancelled'].includes(filter))return `r.status='${filter}'`;
 return '1';
}
export function reservationSearch(url,plansOnly=false){
 const query=(url.searchParams.get('q')||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().slice(0,200);
 if(query){
   let expression="lower(COALESCE(m.name,'')||' '||COALESCE(m.nickname,'')||' '||COALESCE(m.email,'')||' '||COALESCE(m.member_code,'')" + (plansOnly?"":"||' '||COALESCE(r.payment_vs,'')||' '||COALESCE(r.car_nickname,'')||' '||COALESCE(r.car_model,'')||' '||COALESCE(r.car_body,'')") + ")";
   for(const letter of 'áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ')expression=`replace(${expression},'${letter}','${letter.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}')`;
   return {where:`instr(${expression},?)>0`,bindings:[query]};
 }
 return {where:"",bindings:[]};
}
export function reservationListQuery(url){
 const p=url.searchParams,payments=p.get('view')==='payments',bindings=[],parts=[reservationFilterSql(p.get('filter')||'all',payments)];
 const details=(p.get('filters')||'').split(',').filter(Boolean);
 if(!payments&&details.length)parts.push('('+details.map(f=>reservationFilterSql(f)).join(' OR ')+')');
 const search=reservationSearch(url);
 if(search.where){parts.push(search.where);bindings.push(...search.bindings)}
 const drill=cleanDrill(Object.fromEntries(p)),active="r.status IN ('pending','approved')";
 const scopes={active,tents:`(${active} AND r.accommodation='Stan')`,noLodging:`(${active} AND r.accommodation='Bez ubytování')`,
   plans:"r.status='draft'",changes:"EXISTS(SELECT 1 FROM reservation_requests rr WHERE rr.reservation_id=r.id AND rr.status='pending' AND (r.status='approved' OR (r.status='pending' AND rr.request_type='cancellation')))",pending:"r.status='pending'",approvals:`(r.status='pending' OR EXISTS(SELECT 1 FROM reservation_requests pending_request WHERE pending_request.reservation_id=r.id AND pending_request.status='pending' AND (r.status='approved' OR (r.status='pending' AND pending_request.request_type='cancellation'))))`,approved:"r.status='approved'",rejected:"r.status='rejected'",cancelled:"r.status='cancelled'",draft:"r.status='draft'",
   outstanding:`(${active} AND r.amount_due_czk>r.amount_paid_czk)`,overdue:OVERDUE_SQL,
   awaiting:`(${active} AND r.amount_due_czk>r.amount_paid_czk AND NOT COALESCE(${OVERDUE_SQL},0))`,
   overpaid:'r.amount_paid_czk>r.amount_due_czk',recorded:'r.amount_paid_czk>0',
   activePaid:`(${active} AND r.amount_paid_czk>0)`,inactivePaid:`(NOT (${active}) AND r.amount_paid_czk>0)`,
   activeDue:`(${active} AND r.amount_due_czk>0)`,applied:`(${active} AND MIN(r.amount_due_czk,r.amount_paid_czk)>0)`,
   paidActive:`(${active} AND r.amount_due_czk>0 AND r.amount_paid_czk=r.amount_due_czk)`,
   underpaidActive:`(${active} AND r.amount_paid_czk>0 AND r.amount_paid_czk<r.amount_due_czk)`,
   unpaidActive:`(${active} AND r.amount_due_czk>0 AND r.amount_paid_czk=0)`};
 if(drill.scope)parts.push(scopes[drill.scope]);
 if(drill.option){parts.push('EXISTS(SELECT 1 FROM reservation_accommodation da WHERE da.reservation_id=r.id AND da.option_id=?)');bindings.push(drill.option)}
 if(drill.occupancy){parts.push('r.status=?');bindings.push(drill.occupancy)}
 if(drill.attendance){parts.push(active,'r.attendance_type=?');bindings.push(drill.attendance)}
 if(drill.sns){parts.push(active,'r.show_shine=?');bindings.push(drill.sns)}
 if(drill.from){parts.push('date(r.created_at)>=?');bindings.push(drill.from)}
 if(drill.to){parts.push('date(r.created_at)<=?');bindings.push(drill.to)}
 const detail=p.get('id');if(detail){parts.length=0;parts.push('r.id=?');bindings.length=0;bindings.push(detail)}
 if(p.get('queueMember')){parts.push('r.member_id=?');bindings.push(p.get('queueMember').slice(0,128))}
 return{where:parts.join(' AND '),bindings,page:Math.max(1,Math.min(100000,parseInt(p.get('page'))||1)),pageSize:Math.max(1,Math.min(100,parseInt(p.get('pageSize'))||50))};
}
