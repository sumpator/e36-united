import { escapeHtml as esc } from './ui.js?v=20260924-merch2';
import { showValue } from './dashboard-data.js?v=20261222-admin1';
import { canonicalMemberLink } from './member-detail.js?v=20261222-admin1';
import { commandIcon } from './command-icons.js?v=20261222-admin1';
import { formatDate } from './ui.js?v=20260924-merch2';
export const metricInfo = text => `<details class="command-info"><summary>O údajích</summary><p>${esc(text)}</p></details>`;
export function recentPaymentLabel(row) {
  const due=row.amountDueCzk, paid=row.amountPaidCzk;
  if(Number.isFinite(due)&&Number.isFinite(paid))return paid>due?'Přeplatek':due===0?'Bez platby':paid>=due?'Uhrazeno':paid>0?'Částečně uhrazeno':'Čeká na úhradu';
  return ({unpaid:'Evidováno jako neuhrazené',paid:'Evidováno jako uhrazené',underpaid:'Evidována částečná úhrada',overpaid:'Evidován přeplatek',not_required:'Bez platby',refunded:'Vráceno'})[row.paymentStatus]||'Nelze ověřit';
}
export const reservationCount = v => Number.isFinite(v)?`${v.toLocaleString('cs-CZ')} ${v===1?'registrace':v>1&&v<5?'registrace':'registrací'}`:'—';
const number = v => esc(showValue(v)),
  money = v => esc(showValue(v, 'Kč'));
const labels = {
  pending: 'Čeká na schválení',
  approved: 'Schváleno',
  rejected: 'Zamítnuto',
  cancelled: 'Zrušeno',
  draft: 'Koncept'
};
const previewIdentity=item=>item.memberNickname||item.memberName||'United member';
const reservationPreviewType=item=>item.type==='change'?'Žádost o změnu':item.type==='cancellation'?'Žádost o zrušení':'Nová registrace';
const historyPreviewType=item=>item.attendanceStatus==='pending'&&item.showShineStatus==='pending'?'Historie + Show & Shine':item.showShineStatus==='pending'?'Show & Shine':'Historie / účast';
function approvalPreviews(kind,items){
  if(!Array.isArray(items)||!items.length)return '<p class="command-approval-empty">Žádná čekající položka.</p>';
  return `<div class="command-approval-previews">${items.slice(0,2).map(item=>{
    const target={destination:kind==='reservations'?'reservationApprovals':kind==='photos'?'photos':'history',queueMember:item.memberId};
    if(kind==='reservations')target.reservationId=item.id;
    if(kind==='history'){target.historyYear=String(item.year);target.historyClaimType=item.attendanceStatus==='pending'&&item.showShineStatus!=='pending'?'attendance':item.showShineStatus==='pending'&&item.attendanceStatus!=='pending'?'sns':'all';}
    const identity=previewIdentity(item),meta=kind==='photos'?'Fotografie ke schválení':`${kind==='reservations'?reservationPreviewType(item):historyPreviewType(item)} · United ${item.year}`;
    return `<button type="button" class="command-approval-preview" data-dashboard-preview="${esc(JSON.stringify(target))}">${kind==='photos'?`<span class="command-approval-thumb"><img alt="Fotografie od ${esc(identity)}" data-card-media="/api/admin/gallery/media/${encodeURIComponent(item.id)}"/></span>`:`<span class="command-approval-mark" aria-hidden="true">${kind==='reservations'?'R':'U'}</span>`}<span><b>${esc(identity)}</b><small>${esc(meta)}</small></span><span aria-hidden="true">→</span></button>`;
  }).join('')}</div>`;
}
export function paymentOverviewMarkup(data,button){
 if(!data)return '<p data-command-payment-overview>Podrobnosti úhrad zatím nejsou dostupné.</p>';
 const detailTarget=r=>esc(JSON.stringify({destination:'recorded',reservationId:r.reservationId}));
 const recent=Array.isArray(data.recent)?data.recent:[];
 return `<section class="command-payment-overview" data-command-payment-overview><p class="dashboard-definition">Čekající a schválené registrace · vybraný ročník</p>
 <dl class="command-payment-totals">${[['Předepsáno',data.dueCzk],['Skutečně uhrazeno',data.paidCzk],['Zbývá uhradit',data.remainingCzk],['Přeplatky aktivních registrací',data.overpaymentCzk]].map(([label,value],i)=>`<div><dt>${label}</dt><dd>${i===3?money(value):`<button type="button" class="u-metric" data-u-go="${['activeDue','activePaid','outstanding'][i]}" aria-label="${label} · ${money(value)}">${money(value)}</button>`}</dd></div>`).join('')}</dl>
 <details class="u-breakdown"><summary>Jak se počítá cena</summary><p class="command-prescription">${data.breakdownCount?`Doložený předpis: vstupné ${money(data.admissionCzk)} · ubytování ${money(data.lodgingCzk)} (${number(data.breakdownCount)} z ${number(data.activeCount)} registrací).`:'Rozpis vstupného a ubytování není doložen.'} ${data.breakdownCount<data.activeCount?'U zbývajících registrací je známá pouze celková cena. ':''}Úhrada patří celé registraci; mezi vstupné a ubytování se nerozděluje.</p></details>
 <div class="command-payment-links">${button('paidActive','Uhrazené')}${button('underpaidActive','Částečně uhrazené')}${button('unpaidActive','Neuhrazené')}</div>
 <details class="command-payment-ledger"><summary>Poslední úhrady a vratky${recent.length?' · '+recent.length:''}</summary><p class="dashboard-definition">Registrace všech stavů v tomto ročníku; bez plateb samotných příjezdů a Merche. Čas odpovídá evidenci pohybu.</p>
 ${recent.length?recent.map(r=>`<article data-payment-movement="${esc(r.id)}"><header><b>${canonicalMemberLink(r.memberId,r.memberName)}</b><strong>${money(r.amountCzk)}</strong></header><p>${r.source==='legacy-adjustment'?'Úprava evidence úhrady':r.amountCzk<0?'Vratka':'Úhrada'} · ${r.createdAt?esc(formatDate(r.createdAt)):'Datum neuvedeno'}</p><p>${esc(labels[r.status]||r.status)} · ${esc(recentPaymentLabel(r))}</p><dl><div><dt>Předpis</dt><dd>${money(r.amountDueCzk)}</dd></div><div><dt>Uhrazeno celkem</dt><dd>${money(r.amountPaidCzk)}</dd></div><div><dt>Zůstatek</dt><dd>${money(Math.max(0,r.amountDueCzk-r.amountPaidCzk))}</dd></div>${r.amountPaidCzk>r.amountDueCzk?`<div><dt>Přeplatek</dt><dd>${money(r.amountPaidCzk-r.amountDueCzk)}</dd></div>`:''}</dl><button type="button" data-dashboard-preview="${detailTarget(r)}">Detail registrace →</button></article>`).join(''):'<p>Žádné doložené platební pohyby. Starší souhrnné úhrady bez záznamu pohybu se do tohoto seznamu nedoplňují.</p>'}</details></section>`;
}
export function commandCard(id, state, button, chartMarkup) {
  const o = state.summary?.overview,
    p = o?.payments,
    approval = state.summary?.attention?.reservationApprovals;
  if (id === 'approvals') {const previews=state.summary?.attention?.previews||{};return `<div class="command-approvals">${[['reservationApprovals','Registrace',approval?.total,'čeká na rozhodnutí',approval?`Nové ${number(approval.newReservations)} · změny ${number(approval.changes)} · zrušení ${number(approval.cancellations)}`:'Vybraný ročník','reservations','reservations'],['photos','Fotky',o?.gallery?.pending,'ke schválení','Fotky do galerie · všechny ročníky','photos','photos'],['history','Historie United / S&S',o?.history?.pending,'ke kontrole','Všechny ročníky','history','history']].map(([target,label,value,action,scope,icon,kind])=>`<section><span class="command-card-icon">${commandIcon(icon)}</span><h4>${label}</h4><strong><button type="button" class="u-metric" data-u-go="${target}" aria-label="${label} · ${number(value)} · otevřít">${number(value)}</button></strong><span class="command-action-caption">${action}</span><small>${scope}</small>${approvalPreviews(kind,previews[kind])}<span class="command-approval-footer">${button(target,'Zobrazit vše →')}</span></section>`).join('')}</div>${memberQueues(previews)}<p data-command-clear role="status"></p>`;}
  if (id === 'reservation-summary') return `<div class="command-stats"><div><strong data-kpi-reservations><button type="button" class="u-metric" data-u-go="active" aria-label="Aktivní registrace">${number(o?.reservations)}</button></strong><small>aktivních registrací</small></div><div><strong data-kpi-people><button type="button" class="u-metric" data-u-go="active" aria-label="Registrace plánovaných osob">${number(o?.people)}</button></strong><small>plánovaných osob</small></div></div>${(o?.accommodation?.options||[]).map(v=>`<div class="command-capacity"><span>${esc(v.name)}</span><b><button type="button" class="u-metric" data-u-go="reservations" data-u-drill="${esc(JSON.stringify({option:v.id,occupancy:'approved'}))}">${number(v.confirmedUnits)} / ${v.inventoryMode==='unlimited'?'bez limitu':number(v.unitsTotal)}</button></b>${v.inventoryMode!=='unlimited'&&v.unitsTotal>0?`<meter min="0" max="${v.unitsTotal}" value="${v.confirmedUnits}">${number(v.confirmedUnits)}</meter>`:''}<small><button type="button" class="u-metric" data-u-go="reservations" data-u-drill="${esc(JSON.stringify({option:v.id,occupancy:'pending'}))}">Čeká na potvrzení: ${number(v.pendingUnits)} jednotek</button></small></div>`).join('')}${Number.isFinite(o?.accommodation?.tentRegistrations)?`<p class="command-no-accommodation"><button type="button" class="u-metric" data-u-go="tents">Se stanem · platba v kempu · ${reservationCount(o.accommodation.tentRegistrations)}</button></p>`:''}<p class="command-no-accommodation"><button type="button" class="u-metric" data-u-go="noLodging">Bez ubytování · ${reservationCount(o?.accommodation?.none)}</button></p><div class="u-actions"><button type="button" data-u-go="plans">Rozpracované →</button><button type="button" data-remind-plans>Připravit připomenutí →</button></div>${button('accommodation','Detail ubytování →')}${metricInfo('Aktivní registrace zahrnují čekající a schválené. Kapacita ukazuje potvrzené ubytovací jednotky; čekající poptávka je uvedena zvlášť. Ubytování bez limitu nemá procento obsazenosti.')}`;
  if (id === 'payment-summary') return `${paymentOverviewMarkup(state.dashboardAnalytics?.payments,button)}<div class="u-actions"><button type="button" data-open-fio>Párování s Fio →</button></div><div class="command-payments command-payment-context">${[['recorded','Evidovaně uhrazeno',p?.amountPaidCzk,'Všechny evidované platby','green'],['overdue','Po splatnosti',p?.overdue,'Vybraný ročník','red'],['overpaid','Přeplatky',p?.overpaymentCzk,reservationCount(p?.overpaid),'blue']].map(([target,label,value,scope,color])=>`<section data-money-kind="${target}" class="command-money ${!Number.isFinite(value)?'unknown':value===0?'neutral':color}"><small>${label}</small><strong ${target==='recorded'?'data-kpi-recorded':''}>${target==='overdue'?reservationCount(value):money(value)}</strong><small>${scope}</small>${button(target,'Zobrazit →')}</section>`).join('')}</div>${metricInfo('Vybraný ročník. Evidované úhrady a přeplatky zahrnují všechny stavy registrací; zbývající částky aktivní závazky. Po splatnosti je počet registrací, ne částka. Schválení registrace nepotvrzuje její zaplacení.')}`;
  if (id === 'recent') {
    const data = state.dashboardAnalytics?.recent;
    if (!Array.isArray(data)) return '<p>Poslední registrace nelze ověřit. Zkus obnovit data později.</p>';
    return `<p class="dashboard-definition">Nejnovější registrace vybraného ročníku.</p>${data.length ? `<div class="dashboard-table-scroll"><table><thead><tr><th>Vytvořeno</th><th>Člen</th><th>Auto</th><th>Ubytování</th><th>Osoby</th><th>Platba</th><th>Registrace</th><th>Detail</th></tr></thead><tbody>${data.map(r => `<tr><td>${esc(formatDate(r.createdAt))}</td><td>${canonicalMemberLink(r.memberId, r.memberName)}</td><td>${esc(r.carModel || '—')}</td><td>${esc(r.accommodation || 'Bez ubytování')}</td><td>${number(r.crew)}</td><td>${esc(recentPaymentLabel(r))}</td><td><span class="admin-badge admin-badge--${esc(r.status)}">${esc(labels[r.status] || r.status)}</span></td><td><button type="button" data-command-reservation="${esc(r.id)}">Otevřít →</button></td></tr>`).join('')}</tbody></table></div>` : '<p>Žádné uložené registrace v tomto ročníku.</p>'}${button('reservations', 'Zobrazit všechny registrace →')}${metricInfo('Pět posledních vytvořených registrací, včetně zrušených. Data jsou zobrazena v místním čase. Platba vychází z evidované částky a předpisu; u staršího přehledu je označen pouze uložený stav.')}`;
  }
  if (id === 'mailing') {
    const m = state.dashboardMailing?.overview;
    return m ? `<p>Kontakty a připravované kampaně.</p><div class="command-stats"><div><strong>${number(m.totalContacts)}</strong><small>kontaktů</small></div><div><strong>${number(m.campaignDrafts)}</strong><small>konceptů</small></div></div>` : '<p>Uložený Mailing přehled není dostupný.</p>';
  }
  return '';
}

// Group only the visible preview. Opening a category always loads the full member queue.
function memberQueues(previews){
  const groups=new Map();
  for(const [kind,title] of [['reservations','Registrace'],['photos','Fotky'],['history','Historie']]){
    for(const item of previews[kind]||[]){
      if(!item.memberId)continue;
      if(!groups.has(item.memberId))groups.set(item.memberId,{title:previewIdentity(item),types:new Map(),count:0});
      const group=groups.get(item.memberId);
      group.types.set(kind,title);group.count++;
    }
  }
  const multiple=[...groups].filter(([,v])=>v.count>1);
  if(!multiple.length)return '';
  return `<details class="u-group"><summary>Více žádostí od stejného člena</summary>${multiple.map(([id,g])=>`<div class="u-actions">${canonicalMemberLink(id,g.title)}
    ${[...g.types].map(([kind,title])=>`<button type="button" data-member-pending="${kind}" data-pending-member="${esc(id)}">${title} →</button>`).join('')}</div>`).join('')}</details>`;
}
