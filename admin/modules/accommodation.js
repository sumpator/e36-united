import {allocateGuests} from '../../accommodation-allocation.js?v=20261211-allocation1';
import {openMenuSettings} from '../../reservation-services.js?v=20261203-services1';
import { adminCommand, editorProtected, adminEditorDirty } from '../editors.js?v=20260930-arrivals2';
import { accommodationVisualMarkup, bindAccommodationVisualFallbacks } from '../../accommodation-visual.js?v=20260928-flow1';
import { createPhotoBatch, renderPhotoBatch } from '../../photo-batch.js?v=20260928-flow1';
import { apiBaseUrl, apiRequest, apiUpload } from '../api.js?v=20260930-arrivals2';
import { adminState } from '../state.js?v=20260930-arrivals2';
import { setDenied } from '../shell.js?v=20261222-admin1';
import { $, escapeHtml, formatMoney, numeric, toast } from '../ui.js?v=20260924-merch2';

const accommodationPhotoSelections=new Map();
const accommodationGallerySelections=new Map();
const accommodationDisclosureState=new Map();
export function resetAccommodationMedia(){for(const selection of [...accommodationPhotoSelections.values(),...accommodationGallerySelections.values()])selection.clear();accommodationPhotoSelections.clear();accommodationGallerySelections.clear();document.querySelectorAll('[data-local-file]').forEach(node=>delete node.dataset.localFile)}
window.addEventListener('admin:discardfiles',resetAccommodationMedia);
let previewDialog;
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-accommodation-preview]');if(!button)return;
  if(!previewDialog){previewDialog=document.createElement('dialog');previewDialog.className='admin-accommodation-image-dialog';previewDialog.setAttribute('aria-label','Náhled ubytování');previewDialog.innerHTML='<button type="button">Zavřít náhled ×</button><img alt=""/>';previewDialog.querySelector('button').onclick=()=>previewDialog.close();document.body.append(previewDialog);}
  const source=button.querySelector('img'),image=previewDialog.querySelector('img');image.src=source.currentSrc||source.src;image.alt=source.alt;previewDialog.showModal();
});
window.addEventListener('admin:accesslost',()=>previewDialog?.close());

function accommodationAvailability(item){
  if(item.inventoryMode==='unlimited')return '<strong>bez omezení</strong><small>kapacita se neblokuje</small>';
  const soldOut=numeric(item.freeUnits)===0;
  return `<strong class="${soldOut?'is-sold-out':''}">Volné · ${numeric(item.freeUnits)} z ${numeric(item.unitsTotal)}</strong><small>Potvrzeno · ${numeric(item.approvedUnits)}</small>`;
}

const examples=new Map();
function occupancy(item){
  const total=numeric(item.unitsTotal),approved=numeric(item.approvedUnits),pending=numeric(item.pendingUnits),limited=item.inventoryMode!=='unlimited';
  const drill=state=>escapeHtml(JSON.stringify({option:item.id,occupancy:state}));
  return `<div class="u-capacity">
    ${limited&&total?`<div class="u-bar" aria-hidden="true"><i style="width:${100*Math.min(approved,total)/total}%"></i><i style="width:${100*Math.min(pending,Math.max(0,total-approved))/total}%"></i></div>`:''}
    <div class="u-actions"><button type="button" data-dashboard-destination="reservations" data-dashboard-drill="${drill('approved')}">Obsazenost · ${approved} →</button>
    <button type="button" data-dashboard-destination="reservations" data-dashboard-drill="${drill('pending')}">Čeká · ${pending} →</button>
    ${limited?`<b>Po schválení zbude · ${Math.max(0,numeric(item.freeUnits)-pending)}</b>`:''}</div></div>`;
}
function accommodationCard(item){
  const inactive=item.active?'':' is-inactive',photos=Array.isArray(item.photos)?item.photos:[],cover=photos.find(photo=>photo.role==='cover'),additional=photos.filter(photo=>photo.role!=='cover'),hasPhoto=!!cover,photoCount=photos.length,atLimit=photoCount>=5,conflict=numeric(item.pendingConflictUnits);
  const additionalMarkup=additional.length?additional.map((photo,index)=>`<article class="admin-accommodation-gallery-item" data-accommodation-gallery-photo="${escapeHtml(photo.id)}"><img alt="${escapeHtml(item.name)} – doplňková fotografie ${index+1}" loading="lazy" src="${escapeHtml(apiBaseUrl+photo.imageUrl)}"/><div><b>Doplňková ${index+1}</b><small>Pořadí ${index+2} z ${photoCount}</small></div><div class="admin-accommodation-gallery-order"><button aria-label="Posunout fotografii nahoru" data-accommodation-gallery-move="up" ${index===0?'disabled':''} type="button">↑</button><button aria-label="Posunout fotografii dolů" data-accommodation-gallery-move="down" ${index===additional.length-1?'disabled':''} type="button">↓</button><button class="is-danger" data-accommodation-gallery-remove type="button">Odebrat</button></div></article>`).join(''):'<p class="admin-accommodation-gallery-empty">Zatím bez doplňkových fotografií.</p>';
  return `<article class="admin-accommodation-card${inactive}" data-accommodation-id="${escapeHtml(item.id)}">
    <button type="button" class="admin-accommodation-preview" aria-label="Zvětšit náhled: ${escapeHtml(item.name)}" data-accommodation-preview>${accommodationVisualMarkup(item,{apiBaseUrl,className:'admin-accommodation-visual'})}</button>
    <div class="admin-accommodation-head"><div><span class="admin-kicker">${item.kind==='apartment'?'APARTMÁN':item.kind==='cabin'?'CHATKA':'STAN'}${item.active?'':' · NEAKTIVNÍ'}</span><h3>${escapeHtml(item.name)}</h3></div><div class="admin-accommodation-availability">${accommodationAvailability(item)}</div></div>
    <div class="admin-accommodation-summary"><span>max. <b>${numeric(item.capacityPerUnit)}</b> osob / jednotku</span>${numeric(item.unitPriceCzk)?`<span><b>${escapeHtml(formatMoney(item.unitPriceCzk))}</b> / jednotku / noc</span>`:''}<span><b>${escapeHtml(formatMoney(item.personPriceCzk))}</b> / osobu${item.nightlyMinPeople?" / noc":""}</span>${item.nightlyMinPeople?`<span>Účtované minimum · ${numeric(item.nightlyMinPeople)} os.</span>`:''}</div>
    ${occupancy(item)}
    ${conflict?`<p class="admin-capacity-warning">Pro schválení všech žádostí chybí <b>${conflict} ${conflict===1?'jednotka':conflict<5?'jednotky':'jednotek'}</b>.</p>`:''}
    <details data-accommodation-disclosure="photos"><summary>Fotografie · ${photoCount} / 5</summary><div class="admin-accommodation-photo">
      <div><span class="admin-kicker">HLAVNÍ FOTOGRAFIE</span><p>${hasPhoto?'Hlavní fotka je první fotografií galerie. Jeho nahrazení se projeví ve všech rozhraních.':additional.length?'Hlavní fotka chybí. Jako náhled se používá první doplňková fotografie.':'Používá se generovaný přehled z aktuálních parametrů.'}</p></div>
      <label class="admin-photo-picker"><input accept="image/jpeg,image/png,image/webp" data-accommodation-photo-input hidden type="file"/><span>${hasPhoto?'Vybrat náhradu':'Vybrat fotografii'}</span><small>JPG, PNG nebo WebP · automatické zmenšení</small></label>
      <div class="admin-accommodation-photo-preview" data-accommodation-photo-preview hidden></div>
      <div class="admin-accommodation-photo-actions"><button class="admin-button admin-button--primary" data-accommodation-photo-upload disabled type="button">${hasPhoto?'Nahradit fotografii':'Nahrát fotografii'}</button>${hasPhoto?'<button class="admin-button" data-accommodation-photo-remove type="button">Odebrat vlastní foto</button>':''}</div>
    </div>
    <section class="admin-accommodation-gallery" aria-label="Fotografie ubytování">
      <div class="admin-accommodation-gallery-head"><div><span class="admin-kicker">FOTOGRAFIE UBYTOVÁNÍ</span><p>Hlavní a další fotografie v pořadí pro Planner.</p></div><strong>${photoCount} / 5</strong></div>
      <div class="admin-accommodation-gallery-list">${additionalMarkup}</div>
      <div class="admin-accommodation-gallery-upload">
        <label class="admin-photo-picker${atLimit?' is-disabled':''}"><input accept="image/jpeg,image/png,image/webp" multiple data-accommodation-gallery-input ${atLimit?'disabled':''} hidden type="file"/><span>${atLimit?'Limit pěti fotografií je naplněn':'Vybrat další fotografii'}</span><small>JPG, PNG nebo WebP · automatické zmenšení</small></label>
        <div class="admin-accommodation-photo-preview" data-accommodation-gallery-preview hidden></div>
        <button class="admin-button admin-button--primary" data-accommodation-gallery-upload disabled type="button">Nahrát další fotografii</button>
        <p aria-live="polite" class="admin-accommodation-gallery-status" data-accommodation-gallery-status>${atLimit?'Pro další upload nejdřív odeber jednu doplňkovou fotografii.':''}</p>
      </div>
    </section></details>
    <details data-accommodation-disclosure="configuration"><summary>Ceník a nastavení</summary>
      <section class="u-calc"><h4>Ukázková cena ubytování</h4>
        <div class="u-actions"><span>Osob</span><button type="button" data-price-step="-1" aria-label="Ubrat osobu">−</button><b data-price-people>2</b><button type="button" data-price-step="1" aria-label="Přidat osobu">+</button>
        <button type="button" data-price-nights="1" aria-pressed="false">1 noc</button><button type="button" data-price-nights="2" aria-pressed="true">2 noci</button></div>
        <output aria-live="polite" data-price-result></output><small>Podle uložených cen včetně povlečení a místního poplatku. Bez vstupného a stravy.</small>
      </section>
      <form class="admin-config-form" data-accommodation-edit-form>
        <label class="admin-field admin-field--wide"><span>Název</span><input maxlength="80" name="name" required value="${escapeHtml(item.name)}"/></label>
        <label class="admin-field"><span>Druh</span><select name="kind"><option value="cabin" ${item.kind==='cabin'?'selected':''}>Chatka</option><option value="tent" ${item.kind==='tent'?'selected':''}>Stan</option><option value="apartment" ${item.kind==='apartment'?'selected':''}>Apartmán</option></select></label>
        <label class="admin-field"><span>Kapacita</span><select name="inventoryMode"><option value="limited" ${item.inventoryMode==='limited'?'selected':''}>Omezená</option><option value="unlimited" ${item.inventoryMode==='unlimited'?'selected':''}>Bez omezení</option></select></label>
        <label class="admin-field"><span>Počet jednotek</span><input min="0" name="unitsTotal" required type="number" value="${numeric(item.unitsTotal)}"/></label>
        <label class="admin-field"><span>Max. osob / jednotku</span><input max="8" min="1" name="capacityPerUnit" required type="number" value="${numeric(item.capacityPerUnit)}"/></label>
        <label class="admin-field"><span>Cena / jednotku / noc (Kč)</span><input min="0" name="unitPriceCzk" required type="number" value="${numeric(item.unitPriceCzk)}"/></label>
        <label class="admin-field"><span>Minimum účtovaných osob / jednotku (0 pro sazbu za pobyt)</span><input min="0" name="nightlyMinPeople" required type="number" value="${numeric(item.nightlyMinPeople)}"/></label>
        <label class="admin-field"><span>Nákup / osobu / noc (Kč)</span><input min="0" name="purchasePersonNightCzk" required type="number" value="${numeric(item.purchasePersonNightCzk)}"/></label>
        <label class="admin-field"><span>Cena / osobu (Kč)</span><input min="0" name="personPriceCzk" required type="number" value="${numeric(item.personPriceCzk)}"/></label>
        <label class="admin-field"><span>Povlečení / osobu (Kč)</span><input min="0" name="beddingFeePerPersonCzk" required type="number" value="${numeric(item.beddingFeePerPersonCzk)}"/></label>
        <label class="admin-field"><span>Účtování místního poplatku</span><select name="cityTaxBasis"><option value="night" ${item.cityTaxBasis!=='calendar_day'?'selected':''}>Za noc</option><option value="calendar_day" ${item.cityTaxBasis==='calendar_day'?'selected':''}>Kalendářní den včetně odjezdu</option></select></label>
        <label class="admin-field"><span>Taxa / osobu / ${item.cityTaxBasis==='calendar_day'?'kalendářní den včetně odjezdu':'noc'} (Kč)</span><input min="0" name="cityTaxPerPersonPerNightCzk" required type="number" value="${numeric(item.cityTaxPerPersonPerNightCzk)}"/></label>
        <label class="admin-check"><input name="active" type="checkbox" ${item.active?'checked':''}/><span>Aktivní nabídka</span></label>
        <button class="admin-button" data-accommodation-save type="submit">Uložit změny</button>
      </form>
    </details>
  </article>`;
}

export function renderAccommodation(payload){
  const listRoot=$('[data-accommodation-list]');
  let menuButton=document.querySelector('[data-event-meal-settings]');
  if(!menuButton && listRoot){
    menuButton=document.createElement('button');menuButton.type='button';menuButton.dataset.eventMealSettings='';
    menuButton.textContent='Stravování a součet pro kuchyň →';menuButton.className='admin-button';listRoot.after(menuButton);
    menuButton.onclick=()=>openMenuSettings(apiRequest,adminState.selectedEventId);
  }
  if(menuButton)menuButton.hidden=adminState.selectedEventId!=='united-2027';
  const createForm=$('[data-accommodation-create-form]');
  if(createForm){
    createForm.inert=false;
    const edition2027=adminState.selectedEventId==='united-2027';
    const tent=createForm.elements.kind.querySelector('[value=tent]'),unlimited=createForm.elements.inventoryMode.querySelector('[value=unlimited]');
    for(const option of [tent,unlimited]){option.hidden=edition2027;option.disabled=edition2027}
    if(edition2027){if(createForm.elements.kind.value==='tent')createForm.elements.kind.value='cabin';createForm.elements.inventoryMode.value='limited'}
    createForm.elements.name.placeholder=edition2027?'Zděná chatka / Hotelový apartmán':'Např. Chatka A';
    if(createForm.dataset.eventId!==adminState.selectedEventId){
      createForm.dataset.eventId=adminState.selectedEventId;
      createForm.elements.cityTaxBasis.value=edition2027?'calendar_day':'night';
      createForm.elements.capacityPerUnit.defaultValue=adminState.selectedEventId==='united-2027'?'':'4';
    }
  }
  const protectedCards=[...document.querySelectorAll('[data-accommodation-id]')].some(card=>editorProtected(card,payload.options?.find(item=>item.id===card.dataset.accommodationId)?.revision,()=>renderAccommodation(payload)));
  const pendingMedia=[...accommodationPhotoSelections.values(),...accommodationGallerySelections.values()].some(batch=>batch.pending||batch.busy);
  if(protectedCards||pendingMedia){adminState.accommodationItems=payload.options||[];for(const item of adminState.accommodationItems)refreshAccommodationMedia(item);return false}
  for(const selection of [...accommodationPhotoSelections.values(),...accommodationGallerySelections.values()])selection.clear();accommodationPhotoSelections.clear();accommodationGallerySelections.clear();
  adminState.accommodationItems=Array.isArray(payload.options)?payload.options:[];
  $('[data-accommodation-option-count]').textContent=`${adminState.accommodationItems.length} ${adminState.accommodationItems.length===1?'možnost':'možností'}`;
  const list=$('[data-accommodation-list]');
  list.querySelectorAll('[data-accommodation-disclosure]').forEach(detail=>accommodationDisclosureState.set(`${list.dataset.eventId}:${detail.closest('[data-accommodation-id]').dataset.accommodationId}:${detail.dataset.accommodationDisclosure}`,detail.open));
  list.dataset.eventId=adminState.selectedEventId;
  list.innerHTML=adminState.accommodationItems.length?adminState.accommodationItems.map(accommodationCard).join(''):'<div class="admin-empty">Pro tento event zatím nejsou nastavené žádné typy ubytování.</div>';
  list.querySelectorAll('[data-accommodation-disclosure]').forEach(detail=>{detail.open=accommodationDisclosureState.get(`${list.dataset.eventId}:${detail.closest('[data-accommodation-id]').dataset.accommodationId}:${detail.dataset.accommodationDisclosure}`)===true;});
  if(adminState.selectedEventId==='united-2027')list.querySelectorAll('select[name=kind] option[value=tent],select[name=inventoryMode] option[value=unlimited]').forEach(option=>{option.disabled=true;option.hidden=!option.selected});
  for(const card of list.querySelectorAll('[data-accommodation-id]')){
    const calc=card.querySelector('.u-calc'),key=adminState.selectedEventId+':'+card.dataset.accommodationId;
    const state=examples.get(key)||{people:2,nights:2};
    const item=adminState.accommodationItems.find(i=>i.id===card.dataset.accommodationId);
    function show(){
      const units=Math.ceil(state.people/Math.max(1,item.capacityPerUnit));
      const billed=allocateGuests(state.people,units).reduce((n,value)=>n+Math.max(value,numeric(item.nightlyMinPeople)),0);
      const total=units*state.nights*numeric(item.unitPriceCzk)+billed*numeric(item.personPriceCzk)*(item.nightlyMinPeople?state.nights:1)
        +state.people*(numeric(item.beddingFeePerPersonCzk)+(state.nights+Number(item.cityTaxBasis==='calendar_day'))*numeric(item.cityTaxPerPersonPerNightCzk));
      calc.querySelector('[data-price-people]').textContent=state.people;
      calc.querySelector('[data-price-step="-1"]').disabled=state.people===1;
      calc.querySelector('[data-price-step="1"]').disabled=state.people===8;
      for(const b of calc.querySelectorAll('[data-price-nights]'))b.setAttribute('aria-pressed',String(Number(b.dataset.priceNights)===state.nights));
      calc.querySelector('output').textContent=units+'× '+item.name+' · '+formatMoney(total);
    }
    calc.onclick=e=>{
      if(e.target.dataset.priceStep)state.people=Math.max(1,Math.min(8,state.people+Number(e.target.dataset.priceStep)));
      if(e.target.dataset.priceNights)state.nights=Number(e.target.dataset.priceNights);
      examples.set(key,state);show();
    };
    show();
  }
  bindAccommodationVisualFallbacks(list);
}

function accommodationFormPayload(form){
  const data=new FormData(form);
  return {
    name:String(data.get('name')||'').trim(),kind:String(data.get('kind')||''),inventoryMode:String(data.get('inventoryMode')||''),
    unitsTotal:Number(data.get('unitsTotal')),capacityPerUnit:Number(data.get('capacityPerUnit')),unitPriceCzk:Number(data.get('unitPriceCzk')),
    purchasePersonNightCzk:Number(data.get('purchasePersonNightCzk')),nightlyMinPeople:Number(data.get('nightlyMinPeople')),
    personPriceCzk:Number(data.get('personPriceCzk')),beddingFeePerPersonCzk:Number(data.get('beddingFeePerPersonCzk')),
    cityTaxBasis:data.get('cityTaxBasis')||'night',cityTaxPerPersonPerNightCzk:Number(data.get('cityTaxPerPersonPerNightCzk')),active:data.get('active')==='on',
  };
}

export async function saveAccommodation(form,optionId='',reloadEventData){
  const button=$('button[type="submit"]',form);if(button)button.disabled=true;
  try{
    const body=accommodationFormPayload(form);if(!optionId)body.eventId=adminState.selectedEventId;
    await adminCommand(optionId?`/api/admin/accommodation/${encodeURIComponent(optionId)}`:'/api/admin/accommodation',{method:optionId?'PATCH':'POST',body,editor:form});
    toast(optionId?'Ubytování bylo upraveno.':'Ubytování bylo přidáno.');
    if(!optionId&&!adminEditorDirty(form)){form.reset();form.elements.unitsTotal.value=0;form.elements.capacityPerUnit.value=4;form.elements.active.checked=true;form.closest('details').open=false}
    await reloadEventData();
  }catch(error){if(error.status===403){setDenied();return}toast(error.message||'Ubytování se nepodařilo uložit.')}finally{if(button)button.disabled=false}
}

// Refresh only server-owned media, never replace an in-progress configuration form.
function refreshAccommodationMedia(item){
  const card=[...document.querySelectorAll('[data-accommodation-id]')].find(node=>node.dataset.accommodationId===item.id);if(!card)return;
  const template=document.createElement('template');template.innerHTML=accommodationCard(item);const fresh=template.content.firstElementChild;
  for(const selector of ['.admin-accommodation-preview','.admin-accommodation-gallery-list','.admin-accommodation-gallery-head','[data-accommodation-disclosure="photos"] > summary','.admin-accommodation-photo-actions','.admin-accommodation-photo>div:first-child']){
    const current=card.querySelector(selector),next=fresh.querySelector(selector);if(current&&next)current.replaceWith(next);
  }
  const picker=card.querySelector('[data-accommodation-gallery-input]');if(picker)picker.disabled=(item.photos||[]).length>=5;
  bindAccommodationVisualFallbacks(card);renderSelections(item.id);
}
function acceptMedia(receipt){
  if(!receipt?.ok||!receipt.optionId||!Array.isArray(receipt.photos))throw new Error('Server nepotvrdil fotografie.');
  const item=adminState.accommodationItems.find(row=>row.id===receipt.optionId);if(!item)return;
  item.photos=receipt.photos;item.visual=receipt.visual;refreshAccommodationMedia(item);
}
function renderSelections(id){
  const card=[...document.querySelectorAll('[data-accommodation-id]')].find(node=>node.dataset.accommodationId===id);if(!card)return;
  const cover=accommodationPhotoSelections.get(id),gallery=accommodationGallerySelections.get(id);
  if(cover?.pending||gallery?.pending)card.dataset.localFile='true';else delete card.dataset.localFile;
  for(const [batch,name] of [[cover,'photo'],[gallery,'gallery']]){
    const target=card.querySelector('[data-accommodation-'+name+'-preview]');if(target){target.hidden=!batch?.items.length;if(batch)renderPhotoBatch(target,batch);}
    const button=card.querySelector('[data-accommodation-'+name+'-upload]');if(button)button.disabled=!batch?.pending||batch.busy;
  }
}
function queueFor(id,cover=false){
  const selections=cover?accommodationPhotoSelections:accommodationGallerySelections;
  if(!selections.has(id))selections.set(id,createPhotoBatch({maxFiles:cover?1:5,onChange:()=>renderSelections(id),onNotice:toast}));
  return selections.get(id);
}
export function previewAccommodationPhoto(input){
  const id=input.closest('[data-accommodation-id]')?.dataset.accommodationId;if(!id)return;
  const batch=queueFor(id,true);if(batch.busy)return;batch.clear();batch.add(input.files);input.value='';
}
export async function uploadAccommodationPhoto(card,reloadEventData){
  const id=card?.dataset.accommodationId,batch=accommodationPhotoSelections.get(id);if(!batch||batch.busy)return;
  await batch.send(blob=>apiUpload('/api/admin/accommodation/'+encodeURIComponent(id)+'/photo',blob),acceptMedia);
  renderSelections(id);
}

export async function removeAccommodationPhoto(card,reloadEventData){
  const optionId=card?.dataset.accommodationId;if(!optionId)return;
  const button=$('[data-accommodation-photo-remove]',card);button.disabled=true;
  try{acceptMedia(await apiRequest(`/api/admin/accommodation/${encodeURIComponent(optionId)}/photo`,{method:'DELETE'}));toast('Vlastní fotografie byla odebrána.');await reloadEventData()}
  catch(error){if(error.status===403){setDenied();return}toast(error.status&&error.status<500?error.message:'Výsledek odebrání zatím nelze ověřit. Obnov detail před případným opakováním.');button.disabled=false}
}

export function previewAccommodationGalleryPhoto(input){
  const id=input.closest('[data-accommodation-id]')?.dataset.accommodationId;if(!id)return;
  const batch=queueFor(id);batch.add(input.files);input.value='';
}
export async function uploadAccommodationGalleryPhoto(card,reloadEventData){
  const id=card?.dataset.accommodationId,batch=accommodationGallerySelections.get(id);if(!batch||batch.busy)return;
  await batch.send((blob,item)=>apiUpload('/api/admin/accommodation/'+encodeURIComponent(id)+'/photos',blob,{method:'POST',uploadId:item.id}),acceptMedia);
  renderSelections(id);
}

export async function removeAccommodationGalleryPhoto(button,reloadEventData){
  const card=button.closest('[data-accommodation-id]'),photo=button.closest('[data-accommodation-gallery-photo]'),optionId=card?.dataset.accommodationId,photoId=photo?.dataset.accommodationGalleryPhoto;if(!optionId||!photoId)return;
  button.disabled=true;
  try{acceptMedia(await apiRequest(`/api/admin/accommodation/${encodeURIComponent(optionId)}/photos/${encodeURIComponent(photoId)}`,{method:'DELETE'}));toast('Doplňková fotografie byla odebrána.');await reloadEventData()}
  catch(error){if(error.status===403){setDenied();return}toast(error.message||'Fotografii se nepodařilo odebrat.');button.disabled=false}
}

export async function moveAccommodationGalleryPhoto(button,reloadEventData){
  const card=button.closest('[data-accommodation-id]'),photo=button.closest('[data-accommodation-gallery-photo]'),optionId=card?.dataset.accommodationId,photoId=photo?.dataset.accommodationGalleryPhoto,direction=button.dataset.accommodationGalleryMove;if(!optionId||!photoId||!direction)return;
  button.disabled=true;
  try{acceptMedia(await apiRequest(`/api/admin/accommodation/${encodeURIComponent(optionId)}/photos/${encodeURIComponent(photoId)}`,{method:'PATCH',body:{direction}}));toast('Pořadí fotografií bylo změněno.');await reloadEventData()}
  catch(error){if(error.status===403){setDenied();return}toast(error.message||'Pořadí se nepodařilo změnit.');button.disabled=false}
}
