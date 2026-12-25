import { apiRequest } from '../../api.js?v=20260930-arrivals2';
import { $, escapeHtml, toast } from '../../ui.js?v=20260924-merch2';
import { showFrozenMailingPreview } from './preview.js?v=20260930-arrivals2';
import { renderMailingTracking } from './tracking.js?v=20261103-mobile1';

const providerLabels={not_configured:'SMTP2GO · Nenakonfigurováno',api_error:'SMTP2GO · Chyba poskytovatele',domain_missing:'SMTP2GO · Doména chybí',domain_unverified:'SMTP2GO · Doména není ověřena',ready:'SMTP2GO · Připraveno'};
let selected='',sequence=0,current=null,provider=null,onChanged=async()=>{},initialized=false;
const panel=()=>$('[data-mailing-delivery]');
const button=(action,label,disabled=false)=>`<button class="admin-button" data-delivery-action="${action}" type="button"${disabled?' disabled':''}>${escapeHtml(label)}</button>`;

function reviewNotice(row){
  const count=Number(row?.reviewCount||0);
  if(!count)return '';
  const draft=row.status==='draft';
  return `<div class="mc-consent" data-delivery-review>
    <strong>Bez doloženého souhlasu · ${count}</strong>
    ${draft?`<p>Zahrň tyto adresy jen tehdy, když jim tuhle zprávu smíš poslat i bez marketingového souhlasu. Odhlášené a blokované adresy vždy vynecháme.</p>
    <label><input type="checkbox" data-include-review${row.busy||!row.reviewKey?' disabled':''}/> Zahrnout i tyto kontakty do této kampaně</label>`
      :'<p>Tyto adresy jsou součástí výběru pouze pro tuto kampaň. Jejich nastavení odběru se nezměnilo.</p>'}
  </div>`;
}
function refreshCount(){
  if(current?.status!=='draft'||current.busy||current.stale)return;
  const count=current.recipientCount+($('[data-include-review]')?.checked?current.reviewCount:0);
  $('[data-delivery-count]').textContent=String(count);
  $('[data-delivery-action="prepare"]').disabled=!count;
}
function render(){
  const row=current,ready=provider?.ready===true,locked=!!row?.busy;
  panel().innerHTML=`<div class="admin-mailing-card-head"><div><h4>Doručení kampaně</h4></div><strong data-delivery-status>${escapeHtml({draft:'Koncept',prepared:'Připraveno',sent:'Odesláno',archived:'Archiv'}[row?.status]||'Neuložený koncept')}</strong></div>
    <details><summary>Technický stav doručování</summary><p data-provider-status>${escapeHtml(providerLabels[provider?.state]||'SMTP2GO · Chyba poskytovatele')}</p></details>
    <p>E36 United &lt;info@e36united.cz&gt; · ${row?.status==='draft'?'Příjemci po výběru':'Příjemci kampaně'}: <strong data-delivery-count aria-live="polite">${Number(row?.recipientCount||0)}</strong> · Limit: ${Number(provider?.dailyLimit||200)}/den${Number.isSafeInteger(provider?.monthlyRemaining)?` · Měsíčně zbývá: ${Number(provider.monthlyRemaining)}`:''}</p>
    ${!row?'<p>Nejprve ulož koncept. Test používá uložený koncept, skutečné odeslání pouze zmrazený obsah.</p>':''}
    ${locked?'<p role="alert">Operace probíhá nebo vyžaduje ruční ověření výsledku u poskytovatele. Odeslání neopakuj.</p>':''}
    ${row?.status==='draft'?`<label class="admin-field"><span>Testovací e-maily (1–5, oddělené čárkou)</span><input data-delivery-test-addresses autocomplete="off" placeholder="test1@example.invalid"/></label><p>Test neukládá adresy ani nemění příjemce. Nejprve ulož změny editoru. Test se odešle pouze po potvrzení adres.</p>${button('test','Poslat test',!ready||locked)} ${reviewNotice(row)}${button('prepare','Připravit kampaň',locked||!row.recipientCount)}`:''}
    ${row&&row.status!=='draft'?reviewNotice(row):''}
    ${row?.status==='prepared'?`${button('unprepare','Vrátit do konceptu',locked||!!row.providerRequestId)} ${button('send',`ODESLAT ${row.recipientCount} EMAILŮ`,!ready||locked||row.recipientCount>provider.dailyLimit||Number.isSafeInteger(provider?.monthlyRemaining)&&row.recipientCount>provider.monthlyRemaining)}<p>Obsah i příjemci jsou neměnní. Každý příjemce dostane samostatnou zprávu. Odeslání ankety je dostupné jen při podpoře příjemcovských odkazů.</p>`:''}
    <div data-delivery-tracking></div><p data-delivery-message role="status"></p>${button('refresh','Obnovit stav')}`;
}

export async function openMailingDelivery(id=''){
  selected=id;const own=++sequence;current=null;provider=null;
  panel().innerHTML='<p>Načítám stav doručení…</p>';
  try{
    const [status,detail]=await Promise.all([apiRequest('/api/admin/mailing/provider-status'),id?apiRequest(`/api/admin/mailing/campaigns/${encodeURIComponent(id)}/delivery`):null]);
    if(own!==sequence)return;
    provider=status.provider;current=detail?.campaign||null;render();
    if(current?.status==='sent')renderMailingTracking($('[data-delivery-tracking]'),detail.tracking);
    if(detail?.frozenPreview)showFrozenMailingPreview(detail.frozenPreview);
  }catch(error){if(own===sequence)panel().innerHTML=`<p role="alert">${escapeHtml(error.message||'Stav doručení se nepodařilo načíst.')}</p>${button('refresh','Obnovit stav')}`}
}

async function act(action){
  const id=selected;
  if(action==='refresh')return openMailingDelivery(id);
  if(!current||current.busy||current.stale)return;
  if($('[data-mailing-save-state]').classList.contains('is-dirty')){toast('Nejprve ulož změny editoru.');return}
  const row=current,body={};
  if(action==='test'){
    body.addresses=$('[data-delivery-test-addresses]').value.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean);
    if(!body.addresses.length||body.addresses.length>5||body.addresses.some(x=>! /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x))){$('[data-delivery-message]').textContent='Zadej 1 až 5 platných testovacích adres.';return}
    if(!window.confirm(`Poslat test uloženého konceptu „${row.internalName}“ na ${body.addresses.join(', ')}?`))return;
  }
  if(action==='prepare'){
    const include=$('[data-include-review]')?.checked===true;
    const recipientCount=row.recipientCount+(include?row.reviewCount:0);
    const recipients=include?`Příjemců celkem: ${recipientCount}\nBez doloženého souhlasu: ${row.reviewCount}`:`Způsobilí příjemci: ${recipientCount}`;
    if(!window.confirm(`Kampaň: ${row.internalName}\nPředmět: ${row.subject}\n${recipients}\n\nPříprava zmrazí obsah a seznam příjemců.`))return;
    body.confirmation={subject:row.subject,recipientCount,updatedAt:row.updatedAt};
    if(include)Object.assign(body.confirmation,{reviewCount:row.reviewCount,reviewKey:row.reviewKey});
  }
  if(action==='send'){
    const warning=row.reviewCount?`\nPozor, bez doloženého souhlasu: ${row.reviewCount}.\nPokračuj jen tehdy, pokud smíš tuto zprávu poslat i jim.`:'';
    if(!window.confirm(`Kampaň: ${row.internalName}\nOdesílatel: E36 United <info@e36united.cz>\nPředmět: ${row.subject}\nPříjemci: ${row.recipientCount}${warning}\n\nODESLAT ${row.recipientCount} EMAILŮ?`))return;
    body.confirmation={preparationId:row.preparationId,recipientCount:row.recipientCount};
    if(row.reviewCount)body.confirmation.reviewCount=row.reviewCount;
  }
  if(action==='unprepare'&&!window.confirm('Vrátit do draftu a vymazat zmrazený obsah i seznam příjemců?'))return;
  current.busy=true;sequence++;panel().querySelectorAll('button,[data-include-review]').forEach(node=>node.disabled=true);
  try{
    const result=await apiRequest(`/api/admin/mailing/campaigns/${encodeURIComponent(id)}/${action}`,{method:'POST',body});
    if(id!==selected)return;
    await onChanged(id);await openMailingDelivery(id);
    $('[data-delivery-message]').textContent=action==='test'?'SMTP2GO přijalo test. Doručení ověř samostatně. ID: '+(result.providerEmailIds?.join(', ')||result.providerRequestId||'viz SMTP2GO Activity'):'Operace dokončena.';
  }catch(error){
    if(id!==selected)return;
    await openMailingDelivery(id);
    const message=$('[data-delivery-message]');if(message)message.textContent=error.message||'Operace selhala. Před opakováním ověř stav.';
  }
}
export function initializeMailingDelivery({onChange}){
  onChanged=onChange;if(initialized)return;initialized=true;
  panel().addEventListener('change',event=>{if(event.target.matches('[data-include-review]'))refreshCount()});
  panel().addEventListener('click',event=>{const action=event.target.closest('[data-delivery-action]')?.dataset.deliveryAction;if(action)act(action).catch(()=>toast('Stav doručení se nepodařilo obnovit.'))});
}
// Poll only stored D1 delivery/tracking projections; never readiness/provider APIs.
export async function refreshStoredMailingDelivery({signal,isCurrent}){
 if(!selected)return;
 const id=selected,own=sequence,payload=await apiRequest(`/api/admin/mailing/campaigns/${encodeURIComponent(id)}/delivery`,{signal});
 if(!isCurrent()||id!==selected||own!==sequence)return;
 if(!current||current.busy||current.stale)return;
 const changed=['status','recipientCount','reviewCount','reviewKey','updatedAt','preparationId','busy'].some(k=>current[k]!==payload.campaign?.[k]);
 if(changed){
   current.stale=true;
   panel().querySelectorAll('[data-delivery-action]:not([data-delivery-action="refresh"]),[data-include-review]').forEach(node=>node.disabled=true);
   $('[data-delivery-message]').textContent='Kampaň nebo výběr příjemců se změnily. Obnov stav před další akcí.';
   return;
 }
 current=payload.campaign;
 const status=$('[data-delivery-status]');if(status)status.textContent={draft:'Koncept',prepared:'Připraveno',sent:'Odesláno',archived:'Archiv'}[current?.status]||'—';
 if(current?.status==='sent')renderMailingTracking($('[data-delivery-tracking]'),payload.tracking);
}
export function resetMailingDelivery(){sequence++;selected='';current=null;provider=null;if(panel())panel().innerHTML=''}
