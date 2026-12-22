import {apiRequest} from '../api.js?v=20260930-arrivals2';
import {adminState} from '../state.js?v=20260930-arrivals2';
import {$,escapeHtml as esc,formatDate} from '../ui.js?v=20260924-merch2';

const modes={off:'Vypnuto',suggest:'Jen návrhy',auto:'Přesné shody automaticky'};
const dispositions={review:'Ke kontrole',suggest:'Navrženo',confirmed:'Potvrzeno',auto:'Spárováno automaticky',ignored:'Vyřazeno'};
let epoch=0,page=1,onlyOpen=true,version='',shownEvent=null;
function reset(){
  epoch++;version='';page=1;onlyOpen=true;shownEvent=null;
  const panel=$('[data-fio]');panel.open=false;panel.querySelector('[data-fio-list]').replaceChildren();
  panel.querySelector('[data-fio-status]').textContent='';
}
export function clearFio(){reset()}
function row(m){
  const amount=(m.amount_minor/100).toLocaleString('cs-CZ',{maximumFractionDigits:2})+' '+esc(m.currency);
  return `<article class="u-row"><div><strong>${amount}</strong><small>${esc(m.booked)} · pohyb ${esc(m.movement)} · VS ${esc(m.vs||'chybí')}</small></div>
    <div><b>${dispositions[m.disposition]}</b><small>${esc(m.reason)}</small></div>
    <div class="u-actions">${m.candidate?`<button class="admin-button" type="button" data-command-reservation="${esc(m.candidate)}">Registrace</button>`:''}
    ${m.disposition==='suggest'?`<button class="admin-button admin-button--primary" data-fio-confirm="${esc(m.movement)}" type="button">Potvrdit úhradu</button>`:''}
    ${['review','suggest'].includes(m.disposition)?`<button class="admin-button" type="button" data-fio-ignore="${esc(m.movement)}">Vyřadit</button>`:''}</div></article>`;
}
async function load(body){
  const panel=$('[data-fio]'),status=$('[data-fio-status]'),host=$('[data-fio-list]');
  const id=++epoch,event=adminState.selectedEventId;
  if(!panel.open||!event)return;
  const path='/api/admin/fio?eventId='+encodeURIComponent(event);
  shownEvent=event;
  const current=()=>epoch===id&&panel.open&&adminState.selectedEventId===event;
  host.inert=true;status.textContent=body?'Zpracovávám…':'Načítám přehled…';
  try{
    if(body){
      await apiRequest(path,{method:'POST',body:{...body,version},retry:false});
      if(!current())return;
      if(body.action==='sync'||body.action==='confirm')window.dispatchEvent(new Event('admin:invalidate'));
    }
    const p=await apiRequest(path+'&page='+page+'&open='+Number(onlyOpen),{retry:false});
    if(!current())return;
    if(!p.rows.length&&page>1){page--;return load()}
    version=p.version;
    status.textContent=[p.status,p.error,p.mode==='suggest'&&p.lastOk&&!p.error&&p.autoReady===false?'Před zapnutím automatiky načti nový výpis.':'',p.lastOk?'Poslední úspěšná kontrola '+formatDate(p.lastOk):'Zatím bez výpisu.'].filter(Boolean).join(' · ');
    host.innerHTML=`<div class="u-actions">${Object.entries(modes).map(([k,label])=>`<button class="admin-button" type="button" data-fio-mode="${k}" aria-pressed="${p.mode===k}" ${k===p.mode||k!=='off'&&(!p.ready||k==='auto'&&(!p.lastOk||p.error||p.mode!=='suggest'||p.autoReady===false))?'disabled':''}>${label}</button>`).join('')}
      <button class="admin-button" type="button" data-fio-sync ${p.mode==='off'||!p.ready?'disabled':''}>Načíst z Fio</button></div>
      <p>Kontrola každých 10 minut. Automatika platí pro nově načtené přesné shody. Ostatní platby prověř ručně v registraci. Vyřazení pohybu nemění úhradu.</p>
      <div class="u-actions"><button class="admin-button" type="button" data-fio-filter="open" aria-pressed="${onlyOpen}">K vyřízení · ${p.counts.review+p.counts.suggestions}</button>
      <button class="admin-button" type="button" data-fio-filter="all" aria-pressed="${!onlyOpen}">Všechny pohyby · ${p.counts.total}</button><b>Spárováno · ${p.counts.posted}</b></div>
      ${p.rows.map(row).join('')||'<p>Žádné pohyby v tomto výběru.</p>'}
      <div class="u-actions">${page>1?'<button class="admin-button" type="button" data-fio-page="-1">Předchozí</button>':''}${p.more?'<button class="admin-button" type="button" data-fio-page="1">Další</button>':''}</div>`;
  }catch(e){if(current()){status.textContent=e.message;host.innerHTML='<button class="admin-button" type="button" data-fio-refresh>Obnovit přehled</button>'}}
  finally{if(current())host.inert=false}
}
export function initializeFio(){
  const panel=$('[data-fio]');
  panel.ontoggle=()=>{if(panel.open)void load();else reset()};
  panel.onclick=e=>{
    const button=e.target.closest('button');
    if(!button||shownEvent!==adminState.selectedEventId)return;
    const d=button.dataset;
    if(d.fioFilter){onlyOpen=d.fioFilter==='open';page=1;return load()}
    if(d.fioPage){page+=Number(d.fioPage);return load()}
    if('fioRefresh' in d)return load();
    if('fioSync' in d)return load({action:'sync'});
    if(d.fioMode){
      if(!confirm(d.fioMode==='auto'?'Automaticky připisovat nové přesné shody? Potvrzením povoluješ zápis úhrad pod svým oprávněním. Zapnuté zprávy o úhradě se zařadí do fronty.':d.fioMode==='suggest'?'Načítat příchozí platby z účtu tohoto srazu? Navážeme na poslední úspěšnou kontrolu stejného účtu. Při prvním načtení zahrneme i dva předchozí dny.':'Vypnout kontroly Fio?'))return;
      return load({action:'mode',mode:d.fioMode});
    }
    if(d.fioConfirm&&confirm('Připsat tuto úhradu k registraci a spustit běžné potvrzení platby?'))return load({action:'confirm',movement:d.fioConfirm});
    if(d.fioIgnore&&confirm('Vyřadit pohyb z fronty? Platba se nepřipíše.'))return load({action:'ignore',movement:d.fioIgnore});
  };
  for(const name of ['admin:accesslost','admin:eventchanged','admin:viewchange','admin:paymentkind'])window.addEventListener(name,reset);
}
