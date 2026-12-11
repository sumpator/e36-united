import {allocationLabel} from '../../../accommodation-allocation.js?v=20261211-allocation1';
import {reservationStatusPresentation} from '../../reservation-status.js?v=20261031-pixel1';
import qrcode from '../../../vendor/qrcode-generator.mjs?v=20260924-merch2';
import { $, esc } from '../../ui.js?v=20260924-merch2';

const czkFormatter=new Intl.NumberFormat('cs-CZ',{style:'currency',currency:'CZK',maximumFractionDigits:0});
const numericValue=value=>Number(value||0);

export function formatCzk(value){return czkFormatter.format(numericValue(value))}

function paymentLabel(status){return({unpaid:'K platbě',underpaid:'Doplatek',paid:'Zaplaceno',overpaid:'Přeplatek',not_required:'Bez platby'})[status]||'Platba'}
function paymentTotals(payment){return `<dl class="payment-totals"><div><dt>Cena rezervace</dt><dd>${esc(formatCzk(payment.amountDueCzk))}</dd></div><div><dt>Již zaplaceno</dt><dd>${esc(formatCzk(payment.amountPaidCzk))}</dd></div><div><dt>Zbývá</dt><dd>${esc(formatCzk(payment.remainingCzk))}</dd></div></dl>`}

export function reservationPriceBreakdown(reservation){
  const payment=reservation?.payment,total=Number(payment?.amountDueCzk),admission=payment?.admissionCzk??reservation?.admissionCzk,snapshot=reservation?.accommodationSnapshot;
  const lodging=snapshot?.totalCzk??(reservation?.sleep==='Bez ubytování'||reservation?.accommodation==='Bez ubytování'?0:null);
  if(!Number.isFinite(total)||total<0||admission==null||lodging==null||Number(admission)<0||Number(lodging)<0||!Number.isFinite(Number(admission))||!Number.isFinite(Number(lodging))||Math.abs(Number(admission)+Number(lodging)+Number(reservation.mealTotalCzk||0)-total)>.001)return '<p class="payment-breakdown-note">Přesný rozpis vstupného a ubytování není u této rezervace uložený. Celková cena zůstává beze změny.</p>';
  return `${snapshot?`<p data-unit-allocation>${allocationLabel(snapshot.peopleCount,snapshot.unitCount)}</p>`:'' }<dl class="payment-price-breakdown"><div><dt>Vstupné</dt><dd>${esc(formatCzk(admission))}</dd></div><div><dt>Ubytování</dt><dd>${esc(formatCzk(lodging))}</dd></div>${reservation.mealTotalCzk?`<div><dt>Stravování</dt><dd>${esc(formatCzk(reservation.mealTotalCzk))}</dd></div>`:''}<div><dt>Celková cena</dt><dd>${esc(formatCzk(total))}</dd></div></dl>`;
}

export function paymentQrSvg(spayd){
  if(!spayd)return '';
  try{const qr=qrcode(0,'M');qr.addData(spayd,'Byte');qr.make();return qr.createSvgTag({cellSize:4,margin:8,scalable:true})}
  catch(error){console.error('QR payment render failed',error);return ''}
}

export function createReservationPayments(){
  function paymentCard(reservation){
    const payment=reservation?.payment;if(!reservation||!payment)return '';
    const cancelled=reservation.status==='cancelled';
    if(cancelled)return `<article class="member-payment-card payment-status-cancelled"><div class="member-payment-copy"><span class="member-kicker">ZRUŠENÁ REZERVACE</span><h4>Další platba se nepožaduje.</h4><dl><div><dt>Cena v historii</dt><dd>${esc(formatCzk(payment.amountDueCzk))}</dd></div><div><dt>Evidovaně uhrazeno</dt><dd>${esc(formatCzk(payment.amountPaidCzk))}</dd></div></dl>${payment.amountPaidCzk>0?'<p>Finanční vypořádání řeší organizátor. Automatické vrácení peněz se neprovádí.</p>':'<p>Rezervace je zrušená a není co doplácet.</p>'}</div></article>`;
    if(reservation.status!=='approved'||payment.awaitingApproval||reservation.changePending||reservation.cancellationPending){
      const rejected=reservation.status==='rejected',pendingTitle=rejected?'REZERVACE NEBYLA SCHVÁLENA':reservation.changePending?'ZMĚNA ČEKÁ NA SCHVÁLENÍ':'ČEKÁ NA SCHVÁLENÍ',pendingPriceLabel=reservation.changePending?'Aktuální cena':'Cena rezervace';
      return `<article class="member-payment-card payment-status-pending"><div class="member-payment-layout"><div class="member-payment-copy"><span class="member-kicker">${pendingTitle}</span><h4>${rejected?'Platba se teď nepožaduje.':'Do schválení nic nového nedoplácej.'}</h4><dl><div><dt>${pendingPriceLabel}</dt><dd>${esc(formatCzk(payment.amountDueCzk))}</dd></div><div><dt>Již zaplaceno</dt><dd>${esc(formatCzk(payment.amountPaidCzk))}</dd></div></dl><p>${rejected?'Rezervace nebyla schválena.':'United tým rezervaci zkontroluje.'} QR ani nové platební instrukce teď nejsou dostupné.</p></div></div></article>`;
    }
    if(payment.remainingCzk>0&&!payment.configurationReady)return '<article class="member-payment-card"><div class="member-payment-copy"><span class="member-kicker">PLATBA REZERVACE</span><h3>Platební údaje připravujeme.</h3><p>Chybějící platební údaje nelze bezpečně zobrazit. Zkus načtení zopakovat později.</p></div></article>';
    const settled=payment.remainingCzk<=0,qr=!settled&&payment.status!=='overpaid'?paymentQrSvg(payment.spayd):'';
    const deadline=payment.deadline?new Intl.DateTimeFormat('cs-CZ',{dateStyle:'long'}).format(new Date(`${payment.deadline}T12:00:00`)):'—';
    const eventLabel=reservation.year&&reservation.year!=='NEXT'?`E36 United ${reservation.year}`:reservation.title||'E36 United';
    const statusCopy=`${reservationStatusPresentation(reservation).payment||paymentLabel(payment.status)}${payment.overdue?' · po splatnosti':''}`;
    const paymentTitle=payment.status==='overpaid'?`Přeplatek ${formatCzk(payment.overpaymentCzk)}`:payment.status==='underpaid'?`Doplatek ${formatCzk(payment.remainingCzk)}`:payment.status==='unpaid'?`K platbě ${formatCzk(payment.remainingCzk)}`:'Zaplaceno';
    const instructionRows=payment.configurationReady?`<div><dt>Příjemce</dt><dd>${esc(payment.recipientName)}</dd></div><div><dt>Účet</dt><dd>${esc(payment.accountDisplay)}</dd></div><div><dt>Variabilní symbol</dt><dd>${esc(payment.variableSymbol)}</dd></div><div><dt>Zpráva</dt><dd>${esc(payment.message)}</dd></div><div><dt>Splatnost</dt><dd>${esc(deadline)}</dd></div>`:'';
    const headline=settled?`${paymentLabel(payment.status)} ${formatCzk(payment.status==='overpaid'?payment.overpaymentCzk:payment.amountPaidCzk)}`:paymentTitle;
    return `<article class="member-payment-card payment-status-${esc(payment.status)}">${payment.testMode?'<div class="payment-test-warning">TESTOVACÍ PLATBA – NEPLAŤTE</div>':''}<div class="payment-item-head"><h3>${esc(eventLabel)}</h3><span class="payment-status-pill">${esc(statusCopy)}</span></div><div class="member-payment-layout"><div class="member-payment-copy"><h4>${esc(headline)}</h4>${reservationPriceBreakdown(reservation)}${paymentTotals(payment)}${instructionRows?`<dl class="payment-instructions">${instructionRows}</dl>`:''}</div>${qr?`<div class="member-payment-qr"><div>${qr}</div><strong>Naskenuj v bankovní aplikaci</strong><small>QR obsahuje aktuální splatnou částku, stejný VS, zprávu a splatnost.</small></div>`:''}</div></article>`;
  }
  function renderReservationPayment(reservation){
    const detail=$('[data-reservation-payment-detail]'),paymentsList=$('[data-payments-list]');if(!paymentsList)return;
    const payment=reservation?.payment;
    if(!reservation||!payment){if(detail){detail.hidden=true;detail.innerHTML=''}paymentsList.innerHTML='<article class="portal-empty-state"><span aria-hidden="true">✓</span><div><strong>Aktuálně nemáš žádnou platbu k řešení.</strong><p>Platební údaje se zobrazí pouze u skutečné rezervace.</p></div></article>';return}
    const fullCard=paymentCard(reservation);paymentsList.innerHTML=fullCard;paymentsList.insertAdjacentHTML("afterbegin",(reservation.eventId==='united-2027'&&reservation.status==='approved'?`<button type="button" data-member-meals="${esc(reservation.id)}">${reservation.mealTotalCzk?'Upravit':'Přidat'} stravování</button>`:''));if(detail){detail.hidden=true;detail.replaceChildren()}
  }

  return {renderReservationPayment};
}
