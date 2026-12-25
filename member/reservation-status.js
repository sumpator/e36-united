// A concrete decision outranks stale flags from an earlier response.
export function reservationWorkflow(source){
  const approved=source.status==='approved',active=approved||source.status==='pending';
  const record=source.request;
  let request=null;
  if(record?.type==='change'&&approved)request=record;
  if(record?.type==='cancellation'&&(record.status==='approved'?source.status==='cancelled':active))request=record;
  const waiting=record?request?.status==='pending':active;
  const cancellationPending=waiting&&(record?record.type==='cancellation':source.cancellationPending===true);
  // Older responses set changePending for every resubmission with a review date.
  const legacyChange=source.changePending===true&&(approved||!Object.hasOwn(source,'request'));
  const changePending=waiting&&!cancellationPending&&(record?record.type==='change':legacyChange);
  return {request,changePending,cancellationPending};
}

// Presentation only: payment state/eligibility comes from the existing server response.
export function reservationStatusPresentation(reservation,{plan=false,draft=false,open=false,error=false}={}){
  if(error&&!reservation)return {tone:'error',symbol:'!',label:'Chyba načtení',payment:''};
  if(!reservation)return plan?{tone:'neutral',symbol:'◷',label:'Předběžná rezervace',payment:''}:draft||open?{tone:'action',symbol:'!',label:'K dokončení',payment:''}:{tone:'neutral',symbol:'—',label:'Bez rezervace',payment:''};
  const states={approved:{tone:'confirmed',symbol:'✓',label:'Potvrzeno'},pending:{tone:'waiting',symbol:'◷',label:'Čeká na tým'},rejected:{tone:'rejected',symbol:'×',label:'Zamítnuto'},cancelled:{tone:'neutral',symbol:'—',label:'Zrušeno'}};
  const view={...(states[reservation.status]||{tone:'neutral',symbol:'·',label:'Stav rezervace'}),payment:''};
  const {changePending,cancellationPending}=reservationWorkflow(reservation);
  if(cancellationPending)view.label='Zrušení čeká na tým';
  else if(changePending)view.label+=' · žádost čeká na tým';
  const payment=reservation.payment;
  if(cancellationPending&&!['paid','overpaid','not_required'].includes(payment?.status))return view;
  if(reservation.status==='approved'&&payment){
    const unavailable=payment.configurationReady===false&&!['paid','overpaid','not_required'].includes(payment.status);
    view.payment=payment.awaitingApproval||changePending?'Platba čeká na schválení změny':unavailable?'Platební údaje chybí':({unpaid:'Nedoplatek',underpaid:'Nedoplatek',paid:'Zaplaceno',overpaid:'Přeplatek',not_required:'Bez platby'})[payment.status]||'Platební stav nedostupný';
    view.paymentTone=unavailable?'error':payment.status==='paid'?'confirmed':['unpaid','underpaid'].includes(payment.status)?'action':'neutral';
    view.paymentSymbol=unavailable?'!':({unpaid:'!',underpaid:'!',paid:'✓',overpaid:'+',not_required:'—'})[payment.status]||'?';
  }
  return view;
}

export function reservationPaymentAction(reservation,formatAmount){
  const payment=reservation?.payment;
  if(reservation?.status!=='approved'||!payment||payment.awaitingApproval||reservation.changePending||reservation.cancellationPending)return 'Zkontrolovat platby';
  if(payment.status==='overpaid')return 'Přeplatek · detail platby';
  if(payment.status==='paid')return 'Zaplaceno · detail platby';
  if(payment.actionable&&payment.configurationReady&&Number(payment.remainingCzk)>0)return `Doplatit ${formatAmount(payment.remainingCzk)}`;
  return 'Zkontrolovat platby';
}
