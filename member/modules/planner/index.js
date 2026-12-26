import {admissionInfoMarkup,memberAdmissionMarkup} from '../../admission-info.js?v=20261224-entry4';
import {allocationLabel} from '../../../accommodation-allocation.js?v=20261211-allocation1';
import {mealDailyRate,mealLabel,openMealDialog} from './meals.js?v=20261226-stay1';
import {campCharge,mealLabels} from '../../../reservation-services.js?v=20261203-services1';
import { selectPrimaryCar } from '../../../member-portal-state.js?v=20261225-flow1';
import { resolveStay } from '../../../event-stay.js';
import { accommodationVisualMarkup, bindAccommodationVisualFallbacks } from '../../../accommodation-visual.js?v=20260928-flow1';
import { accommodationGalleryCue, accommodationPhotos, bindAccommodationGalleryTrigger } from '../../../accommodation-gallery.js?v=20261226-stay1';
import { MAX_RESERVATION_CREW, newerPlannerDraft, validatePlannerDraft, plannerBaseKey } from '../../../planner-state.js?v=20261125-stay1';
import { $, esc, setButtonBusy, toast } from '../../ui.js?v=20260924-merch2';
import { createReservationPayments, formatCzk } from './payments.js?v=20261225-flow1';
import { normalizeAccommodationOption, normalizeReservation } from './reservation.js?v=20261225-flow1';
import { isAuthorizationFailure } from '../../refresh.js?v=20260907-feedback';
import { createMemberPlannerExperience } from './weekend-layout.js?v=20261218-car1';
import { reservationPaymentAction, reservationStatusPresentation } from '../../reservation-status.js?v=20261225-flow1';

const plannerHandoffPrefix='e36UnitedPlannerHandoff:v1:';

export function createMemberPlanner({
  apiBaseUrl,
  apiRequest,
  getCurrentUser,
  getData,
  setReservation,
  renderActionCenter,
  openSection,
  getPrivateCarPhotoUrl,
  hasPrivateCarPhotoUrl,
  onReservationSaved,
  formatApiError,
  plannerDraftKey='e36UnitedPlannerDraftV19',
  initialHandoffId='',
}){
  let reservationState={registrationOpen:false,event:null,message:'',accommodationOptions:[]};
  let pendingPlannerHandoffId=initialHandoffId;
  let plannerHandoffMemory=null;
  let activePlannerHandoff=null;
  let plannerHandoffChoice='none';
  let plannerHandoffApplied=false;
  let plannerDraftSyncState='idle';
  let legacyPlannerDraftApplied=false;
  let approvedChangeMode=false;
  let plannerModalMode='';
  let approvedCurrentOptionReleased=false;
  let bound=false;
  let preliminary=null,preliminaryEnabled=false,preliminaryAvailable=true,preliminaryApplied=false;
  let reservationCarSaving=false,reservationCarGeneration=0,editingCarFor=null;
  let editorDraft=null,draftTimer=0,draftGeneration=0,draftPending=null,draftWrite=null,draftState='',draftStoredLocally=false;
  const draftContext=()=>`${getCurrentUser()?.uid||''}|${reservationState.event?.id||''}`;
  const editorKey=()=>`${plannerHandoffPrefix}${draftContext()}`;
  const baseKey=()=>plannerBaseKey(getData().reservation,preliminary);
  function draftApplicable(draft){return !!draft?.editor&&!!getCurrentUser()?.uid&&draft.editor.accountId===getCurrentUser().uid&&draft.eventId===reservationState.event?.id&&draft.editor.baseKey===baseKey()}
  function renderDraftState(){let node=reservationForm?.querySelector('[data-planner-draft-status]');if(!node&&reservationForm){node=document.createElement('p');node.dataset.plannerDraftStatus='';node.setAttribute('role','status');reservationForm.append(node)}if(node)node.textContent=draftState}
  function rememberEditorDraft(){
    if(!getCurrentUser()||!reservationState.event||!reservationForm)return;
    const r=getData().reservation,mode=plannerModalMode==='change'?'change':r?'reservation':'plan';
    if(r&&!reservationFormIsEditable(r))return;
    const f=reservationForm.elements,arrival=f.arrival.value,without=arrival==='Jen na otočku'||f.sleep.value==='Bez ubytování',created=Math.max(Date.now(),Date.parse(editorDraft?.createdAt||0)+1);
    if(!formStay())return;
    const draft=validatePlannerHandoff({version:1,source:'weekend-planner',draftId:editorDraft?.draftId||crypto.randomUUID(),eventId:reservationState.event.id,eventYear:reservationState.event.year,createdAt:new Date(created).toISOString(),expiresAt:new Date(created+7*86400000).toISOString(),arrival,...resolveStay({arrival,departure:f.departure.value}),crew:Number(f.crew.value),accommodation:without?'Bez ubytování':f.sleep.value,accommodationUnits:without?0:Number(f.crew.value),accommodationOptionId:without?null:f.accommodationOptionId.value||null,showShine:f.showshine.value,editor:{accountId:getCurrentUser().uid,mode,baseKey:baseKey(),carId:f.carId.value||null,note:f.note.value,crewDetails:String(f.preliminaryCrewDetails?.value||'').split('\n').map(s=>s.trim()).filter(Boolean)}});
    if(!draft){draftState='Rozpracované údaje zatím nelze uložit. Zkontroluj vyplněné hodnoty.';renderDraftState();return}
    editorDraft=draft;draftPending=draft;
    draftStoredLocally=false;try{localStorage.setItem(editorKey(),JSON.stringify(draft));draftStoredLocally=true;draftState='Rozpracovaný plán uložen v tomto prohlížeči';}catch{draftState='Ukládání do prohlížeče není dostupné. Ověřuji uložení na server.'}
    clearTimeout(draftTimer);draftTimer=setTimeout(()=>void flushEditorDraft(),500);renderDraftState();
    return draft;
  }
  async function flushEditorDraft(){
    clearTimeout(draftTimer);if(draftWrite)return draftWrite;if(!draftPending)return;
    const generation=draftGeneration,context=draftContext();
    draftWrite=(async()=>{let savedDraft=null;while(draftPending&&generation===draftGeneration&&context===draftContext()){
      const draft=draftPending;draftPending=null;
      try{const saved=await apiRequest('/api/planner-draft',{method:'PUT',body:{draft}});if(generation!==draftGeneration||context!==draftContext())return;
        if(!saved?.accepted||saved?.draft?.createdAt!==draft.createdAt)throw new Error('Novější koncept na serveru nebyl přepsán.');
        if(editorDraft?.createdAt===draft.createdAt){draftState='Rozpracovaný plán uložen';savedDraft=draft}
      }catch{if(generation!==draftGeneration||context!==draftContext())return;draftState=draftStoredLocally?'Serverové uložení se nezdařilo. Koncept zůstává v tomto prohlížeči.':'Koncept se nepodařilo uložit. Neodcházej bez výslovného uložení.';}
      renderDraftState();
    }return savedDraft})().finally(()=>{draftWrite=null;if(draftPending)queueMicrotask(()=>void flushEditorDraft())});return draftWrite;
  }
  function restoreEditorDraft(draft){
    draft=validatePlannerHandoff(draft);if(!draftApplicable(draft))return false;editorDraft=draft;preliminaryApplied=true;
    setPlannerCar(draft.editor.carId);
    const f=reservationForm.elements;for(const [key,value] of Object.entries({arrival:draft.arrival,departure:draft.departure,crew:draft.crew,sleep:draft.accommodation,accommodationUnits:draft.accommodationUnits,showshine:draft.showShine,note:draft.editor.note,preliminaryCrewDetails:draft.editor.crewDetails.join('\n')}))if(f[key])f[key].value=value;
    renderAccommodationOptionChoices(draft.accommodationOptionId||'');syncMemberSleep();draftState='Obnoven rozpracovaný plán — před odesláním ověř aktuální nabídku.';renderDraftState();return true;
  }
  async function clearEditorDraft(){
    clearTimeout(draftTimer);draftPending=null;await draftWrite;
    try{localStorage.removeItem(editorKey())}catch{}editorDraft=null;draftState='';renderDraftState();
  }
  const preliminaryMode=()=>!getData().reservation&&!reservationState.registrationOpen&&preliminaryAvailable&&preliminaryEnabled;

  const reservationForm=$('[data-reservation-form]');
  const reservationCarChoiceRoot=$('[data-reservation-car-choice]');
  const addCarOption='<option value="__add_car__">+ Přidat auto…</option>';
  const arrivalSelect=reservationForm?.elements?.arrival;
  const sleepField=$('[data-member-sleep-field]');
  const crewInput=reservationForm?.elements?.crew,accommodationUnitsInput=reservationForm?.elements?.accommodationUnits,sleepSelect=reservationForm?.elements?.sleep;
  const accommodationOptionField=$('[data-accommodation-option-field]'),accommodationOptionLabel=$('[data-accommodation-option-label]'),accommodationOptionSelect=reservationForm?.elements?.accommodationOptionId,accommodationAvailability=$('[data-accommodation-availability]');
  const accommodationPreview=$('[data-accommodation-preview]');
  const changeModal=$('[data-reservation-change-modal]'),changeHost=$('[data-reservation-change-host]'),changeRecap=$('[data-reservation-change-recap]'),changePrice=$('[data-reservation-change-price]');
  const planOpen=$('[data-member-plan-open]'),planRecap=$('[data-member-plan-recap]'),preliminaryDetail=$('[data-preliminary-detail]');
  const reservationFormHome=document.createComment('reservation-form-home');
  if(reservationForm)reservationForm.before(reservationFormHome);
  const plannerExperience=createMemberPlannerExperience(reservationForm,()=>(
    plannerModalMode==='plan'&&!getData().reservation&&reservationState.registrationOpen
  ));
  const photoSlot=reservationForm?.querySelector('[data-member-accommodation-preview-slot]');
  const campNotice=reservationForm?.querySelector('[data-camp-notice]');
  const ownTent=(sleep=sleepSelect?.value)=>reservationState.event?.id==='united-2027'&&sleep==='Stan';
  let changeModalRestoreFocus=null,changeModalBaseline='',changeModalScroll={x:0,y:0};
  const reservationPayments=createReservationPayments();
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-member-meals]'),reservation=getData().reservation;
    if(button && reservation && button.dataset.memberMeals===reservation.id)
      void openMealDialog(apiRequest,'/api/reservations/'+encodeURIComponent(reservation.id)+'/meals',async()=>{
        try{setReservation(await loadCurrentReservation());renderReservation();onReservationSaved()}
        catch{toast('Stravování je uložené. Pro aktuální částku obnov stránku.')}
      });
  });
  $('[data-reservation-payment-link]')?.addEventListener('click',openReservationPayments);
  window.addEventListener('member:trip-payment',openReservationPayments);
  document.addEventListener('click',event=>{if(event.target.closest('[data-trip-payment-link]')&&event.button===0&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey){event.preventDefault();openReservationPayments()}});

  function decodePlannerHandoff(value){
    try{
      const normalized=String(value||'').replace(/-/g,'+').replace(/_/g,'/'),padding='='.repeat((4-normalized.length%4)%4);
      const binary=atob(normalized+padding),bytes=Uint8Array.from(binary,char=>char.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    }catch(error){console.debug('Weekend Planner handoff could not be decoded.',error);return null}
  }
  function validatePlannerHandoff(candidate){
    if(!candidate)return null;
    const without=candidate.arrival==='Jen na otočku'||candidate.accommodation==='Bez ubytování';
    return validatePlannerDraft({...candidate,accommodationUnits:without?0:candidate.crew});
  }
  function cleanupPlannerHandoffs(){
    try{for(let index=localStorage.length-1;index>=0;index--){const key=localStorage.key(index);if(!key?.startsWith(plannerHandoffPrefix))continue;let valid=null;try{valid=validatePlannerHandoff(JSON.parse(localStorage.getItem(key)||'null'))}catch{}if(!valid)localStorage.removeItem(key)}}
    catch(error){console.debug('Weekend Planner cleanup is unavailable.',error)}
  }
  function stripHandoffFragment(){
    const url=new URL(window.location.href),fragment=new URLSearchParams(url.hash.replace(/^#/,''));
    if(!fragment.has('handoff'))return;
    fragment.delete('handoff');url.hash=fragment.toString()?`#${fragment}`:'';
    try{history.replaceState(null,'',`${url.pathname}${url.search}${url.hash}`)}catch(error){console.debug('Weekend Planner address cleanup is unavailable.',error)}
  }
  function hydratePlannerHandoffFromUrl(){
    cleanupPlannerHandoffs();
    const fragment=new URLSearchParams(window.location.hash.replace(/^#/,'')),encoded=fragment.get('handoff');if(!encoded)return;
    const handoff=validatePlannerHandoff(decodePlannerHandoff(encoded));
    if(handoff&&(!pendingPlannerHandoffId||handoff.draftId===pendingPlannerHandoffId)){
      pendingPlannerHandoffId=handoff.draftId;plannerHandoffMemory=handoff;
      try{localStorage.setItem(`${plannerHandoffPrefix}${handoff.draftId}`,JSON.stringify(handoff))}catch(error){console.debug('Weekend Planner handoff remains in the URL for reload.',error);return}
    }
    stripHandoffFragment();
  }
  function loadPlannerHandoff(){
    if(!pendingPlannerHandoffId)return null;
    let candidate=plannerHandoffMemory?.draftId===pendingPlannerHandoffId?plannerHandoffMemory:null;
    if(!candidate){try{candidate=JSON.parse(localStorage.getItem(`${plannerHandoffPrefix}${pendingPlannerHandoffId}`)||'null')}catch(error){console.debug('Weekend Planner handoff storage is unavailable.',error)}}
    const valid=validatePlannerHandoff(candidate);
    try{const owner=localStorage.getItem(`e36UnitedPlannerHandoffOwner:v1:${pendingPlannerHandoffId}`);if(owner&&owner!==getCurrentUser()?.uid)return null}catch{return null}
    if(!valid){try{localStorage.removeItem(`${plannerHandoffPrefix}${pendingPlannerHandoffId}`)}catch{}return null}
    if(!plannerEventMatches(valid)){toast('Uložený plán patří jinému nebo již ukončenému ročníku. Vyber nový pobyt.');return null}
    plannerHandoffMemory=valid;return valid;
  }
  function plannerEventMatches(draft){const event=reservationState.event;return !!draft&&!!event&&draft.eventId===event.id&&draft.eventYear===Number(event.year)}

  function reset({leaving=false}={}){
    // Retain a public plan through sign-in/retry, never pass it to the next user.
    if(leaving){pendingPlannerHandoffId='';plannerHandoffMemory=null;plannerHandoffChoice='none';plannerHandoffApplied=false}
    reservationCarGeneration++;reservationCarSaving=false;editingCarFor=null;
    clearTimeout(draftTimer);++draftGeneration;draftPending=null;editorDraft=null;draftState='';
    if(changeModal&&!changeModal.hidden)closeChangePlanner({force:true,render:false});
    preliminary=null;preliminaryEnabled=false;preliminaryAvailable=true;preliminaryApplied=false;
    reservationState={registrationOpen:false,event:null,message:'',accommodationOptions:[]};plannerDraftSyncState='idle';activePlannerHandoff=null;legacyPlannerDraftApplied=false;approvedChangeMode=false;plannerModalMode='';approvedCurrentOptionReleased=false;
    reservationForm?.reset();if(reservationForm?.elements?.note)reservationForm.elements.note.value='';const cancelNote=$('[data-cancel-request-note]');if(cancelNote)cancelNote.value='';setReservationFormStatus();
  }

  async function loadCurrentReservation(){
    const user=getCurrentUser();
    const requested=new URL(location.href).searchParams.get('reservation');
    const payload=await apiRequest('/api/reservations/current'+(requested?'?reservation='+encodeURIComponent(requested):''));
    if(getCurrentUser()!==user)throw new Error('api_auth_required');
    reservationState={
      registrationOpen:payload?.registrationOpen===true,
      event:payload?.event||null,
      message:payload?.message||'',
      accommodationOptions:Array.isArray(payload?.accommodationOptions)?payload.accommodationOptions.map(normalizeAccommodationOption).filter(option=>option.id):[],
    };
    if(!payload?.reservation){
      try{const interest=await apiRequest('/api/preliminary-reservations/current');if(getCurrentUser()!==user)throw new Error('api_auth_required');preliminary=interest.event?.id===reservationState.event?.id?interest.preliminary:null;preliminaryEnabled=Boolean(reservationState.event&&interest.event?.id===reservationState.event.id&&interest.enabled===true);preliminaryAvailable=true;preliminaryApplied=false;}
      catch(error){if(getCurrentUser()!==user||isAuthorizationFailure(error))throw error;preliminaryAvailable=false;preliminaryEnabled=false;}
    }else{preliminary=null;preliminaryEnabled=false;}
    return normalizeReservation(payload?.reservation);
  }

  function applyPreliminary(){
    if(preliminaryApplied||preliminary?.status!=='active'||getData().reservation||!reservationForm)return;
    const p=preliminary.preferences;
    setPlannerCar(p.carId);
    for(const [field,value] of Object.entries({arrival:p.arrival,departure:resolveStay(p)?.departure,crew:p.crew,sleep:p.accommodation,accommodationUnits:p.accommodationUnits,showshine:p.showShine,note:p.note,preliminaryCrewDetails:(p.crewDetails||[]).join('\n')}))if(reservationForm.elements[field])reservationForm.elements[field].value=value??'';
    renderAccommodationOptionChoices(p.accommodationOptionId||'');syncMemberSleep();preliminaryApplied=true;
  }
  function renderPlanRecap(){
    if(!planRecap)return;planRecap.hidden=true;planRecap.replaceChildren();
  }
  function personalTitle(title,year){
    const name=String(title||'').trim();
    if(/^(?:E36 )?United(?: (?:20\d{2}|NEXT))?$/i.test(name)||!name)return 'Tvůj E36 United';
    return 'Tvoje rezervace · '+(year&&name.endsWith(' '+year)?name.slice(0,-String(year).length-1):name);
  }
  function eventDisplayName(){return reservationState.event?.title||`E36 United ${reservationState.event?.year||'NEXT'}`}
  function preliminaryAccommodationName(preferences){
    if(!preferences||preferences.arrival==='Jen na otočku'||preferences.accommodation==='Bez ubytování')return 'Bez ubytování';
    if(ownTent(preferences.accommodation))return 'Stan';
    return reservationState.accommodationOptions.find(option=>option.id===preferences.accommodationOptionId)?.name||'Dříve vybraná varianta už není dostupná';
  }
  function staySummaryParts(value){
    const stay=resolveStay(value);
    if(!stay)return {primary:'Upřesni termín pobytu',secondary:''};
    if(!stay.nights)return {primary:'Jen na otočku',secondary:'Bez noclehu'};
    return {primary:stay.arrival+' → '+stay.departure.toLowerCase(),secondary:stay.nights+(stay.nights===1?' noc':' noci')};
  }
  function summaryValue(primary,secondary=''){return `<span class="registration-summary-value"><b>${esc(primary)}</b>${secondary?`<span>${esc(secondary)}</span>`:''}</span>`}
  function peopleText(value){const count=Number(value||0);return `${count} ${count===1?'osoba':count>=2&&count<=4?'osoby':'osob'}`}
  function registrationCarAction(car,{booked=false,editable=true}={}){
    if(!car&&!booked)return `<button class="member-summary-car-action is-empty" data-registration-car-action type="button"><span><small>AUTO</small><b>Auto přidám později</b></span><em>+ Přidat auto</em></button>`;
    const name=car?.nickname||car?.model||'Auto není vybrané';
    const detail=[car?.model,car?.body].filter(value=>value&&value!==name).join(' · ');
    const controls=booked&&editable?' aria-controls="reservation-car-menu"':'';
    return `<button class="member-summary-car-action car-cover" data-registration-car-action type="button"${controls}${editable?'':' disabled'}>
      <span class="car-cover-photo" data-reservation-car-hero hidden></span>
      <small>AUTO</small><b>${esc(name)}</b>${detail?`<span class="car-cover-model">${esc(detail)}</span>`:''}
      ${editable?`<em>${car?.id?'Změnit auto':'Vybrat auto'} <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 6 4 4 4-4"/></svg></em>`:''}
    </button>`;
  }
  function renderPreliminarySummary(){
    const summary=$('[data-reservation-summary]'),draft=draftApplicable(editorDraft)?editorDraft:!getData().reservation?activePlannerHandoff:null,p=draft?{...draft,carId:draft.editor?.carId}:preliminary?.status==='active'?preliminary.preferences:null;if(!summary)return;
    if(!p){summary.innerHTML='<p>Pobyt a posádku připravíš v Planneru.</p>';return}
    const car=plannerCar(plannedCarId()),crew=Number(p.crew||0),stay=staySummaryParts(p),without=p.arrival==='Jen na otočku'||p.accommodation==='Bez ubytování',option=without?null:reservationState.accommodationOptions.find(item=>item.id===p.accommodationOptionId),people=Number(p.accommodationUnits||0),estimate=option?.active&&people>0?priceAccommodation(option,people,resolveStay(p)?.nights):null;
    const accommodationPrimary=ownTent(p.accommodation)?'Stan':without?'Bez ubytování':peopleText(people),accommodationSecondary=ownTent(p.accommodation)?'Platba na místě v kempu':without?'':estimate?`${estimate.unitCount}× ${option.name}`:preliminaryAccommodationName(p);
    summary.innerHTML=`<div class="reservation-car-tile">${registrationCarAction(car)}</div><div><small>PŘÍJEZD A POBYT</small>${summaryValue(stay.primary,stay.secondary)}</div><div><small>POSÁDKA</small>${summaryValue(peopleText(crew))}</div><div><small>SHOW &amp; SHINE</small>${summaryValue(p.showShine||'—')}</div><div class="member-summary-accommodation"><small>UBYTOVÁNÍ</small>${summaryValue(accommodationPrimary,accommodationSecondary)}</div>`;
    renderReservationCarPhoto(null);
  }
  function renderPreliminaryAccommodation(){
    const container=$('[data-preliminary-accommodation]'),p=preliminary?.status==='active'?preliminary.preferences:null;if(!container)return;
    container.hidden=!p;container.replaceChildren();if(!p)return;
    const without=p.arrival==='Jen na otočku'||p.accommodation==='Bez ubytování',option=without?null:currentPreliminaryAccommodationOption(),people=Number(p.accommodationUnits||0),estimate=option?.active&&people>0?priceAccommodation(option,people,resolveStay(p)?.nights):null;
    if(ownTent(p.accommodation)&&!without){
      container.innerHTML='<div class="reservation-preliminary-price-head"><span>UBYTOVÁNÍ</span><b>Stan</b><strong>Platba přímo v kempu</strong></div>';
      return;
    }
    if(without){container.innerHTML='<div class="reservation-preliminary-price-head"><span>UBYTOVÁNÍ A CENA</span><b>Bez ubytování</b><strong>Orientačně 0 Kč</strong></div>';return}
    if(!option||!option.active){container.innerHTML=`<div class="reservation-preliminary-price-head"><span>UBYTOVÁNÍ</span><b>${esc(preliminaryAccommodationName(p))}</b><strong>Cenu teď nelze určit</strong></div><p>Vybraná varianta už není v aktuální nabídce. Při úpravě zvol dostupnou možnost.</p>`;return}
    const photos=accommodationPhotos(option),rows=estimate?[[`${estimate.unitCount}× ${option.name} · ${estimate.nights} ${estimate.nights===1?'noc':'noci'}`,estimate.baseTotalCzk],['Poplatek za osoby',estimate.personTotalCzk],['Povlečení',estimate.beddingTotalCzk],[option.cityTaxBasis==='calendar_day'?'Místní poplatek · včetně dne odjezdu':'Místní poplatek',estimate.cityTaxTotalCzk]].filter(([,value])=>value>0):[];
    container.innerHTML=`<button class="accommodation-gallery-trigger" data-preliminary-accommodation-gallery type="button">${accommodationVisualMarkup(option,{apiBaseUrl,nights:estimate?.nights||reservationNights(p.arrival),className:'accommodation-visual--compact member-saved-accommodation-visual'})}${accommodationGalleryCue(photos.length)}</button><div class="reservation-preliminary-price-head"><span>UBYTOVÁNÍ A CENA</span><b>${esc(peopleText(people))} · ${esc(estimate?.unitCount||0)}× ${esc(option.name)}</b><strong>${estimate?`Orientačně ${esc(formatCzk(estimate.totalCzk))}`:'Cena není dostupná'}</strong></div>${rows.length?`<details class="reservation-saved-price-details"><summary>Orientační rozpis ceny <span aria-hidden="true">＋</span></summary><div>${rows.map(([label,value])=>`<small><span>${esc(label)}</span><b>${esc(formatCzk(value))}</b></small>`).join('')}<strong><span>ORIENTAČNĚ CELKEM</span><b>${esc(formatCzk(estimate.totalCzk))}</b></strong></div></details>`:''}`;
    bindAccommodationVisualFallbacks(container);bindAccommodationGalleryTrigger($('[data-preliminary-accommodation-gallery]',container),option,{apiBaseUrl});
  }
  function renderPreliminary(){
    const active=preliminary?.status==='active',visible=!getData().reservation;
    if(!preliminaryDetail)return;preliminaryDetail.hidden=!visible;
    const crewField=$('[data-preliminary-crew]');if(crewField)crewField.hidden=plannerModalMode!=='plan'||reservationState.registrationOpen;
    if(reservationForm?.elements?.preliminaryCrewDetails)reservationForm.elements.preliminaryCrewDetails.readOnly=!preliminaryMode();
    const cancel=$('[data-preliminary-cancel]');if(cancel)cancel.hidden=!active||!preliminaryAvailable;
    const disclaimer=$('[data-member-plan-disclaimer]');if(disclaimer)disclaimer.hidden=!active;
    if(!visible)return;
    const title=$('[data-member-plan-title]'),addCar=$('[data-preliminary-add-car]');renderPlanRecap();renderPreliminarySummary();renderPreliminaryAccommodation();if(addCar)addCar.hidden=getData().cars.length>0||!!$('[data-registration-car-action].is-empty');
    if(title)title.textContent='Přehled ubytování';
    if(!preliminaryAvailable){if(title)title.textContent='Stav nelze ověřit';planOpen.hidden=true;return}
    if(active){
      planOpen.hidden=!reservationState.registrationOpen&&!preliminaryEnabled;planOpen.dataset.planAction=reservationState.registrationOpen?'convert':'edit';planOpen.innerHTML=reservationState.registrationOpen?'Zkontrolovat a potvrdit registraci <span>→</span>':'Upravit předběžnou registraci <span>→</span>';
      applyPreliminary();return;
    }
    const drafted=draftApplicable(editorDraft)||!!activePlannerHandoff;
    if(reservationState.registrationOpen){planOpen.hidden=false;planOpen.dataset.planAction='reserve';planOpen.innerHTML=(drafted?'Dokončit registraci na sraz':'Vyplnit registraci')+' <span>→</span>';return}
    planOpen.hidden=!preliminaryEnabled;planOpen.dataset.planAction='create';planOpen.innerHTML=(drafted?'Dokončit předběžnou registraci':'Vyplnit předběžnou registraci')+' <span>→</span>';
  }
  async function cancelPreliminary(){
    if(preliminary?.status!=='active')return;
    if(!window.confirm('Opravdu chceš zrušit uloženou předběžnou registraci?'))return;
    const user=getCurrentUser(),button=$('[data-preliminary-cancel]');setButtonBusy(button,true,'Ruším…');
    try{const payload=await apiRequest('/api/preliminary-reservations/current',{method:'DELETE',body:{eventId:preliminary.eventId,revision:preliminary.revision}});if(getCurrentUser()!==user)return;preliminary=payload.preliminary;preliminaryApplied=false;renderReservation();toast('Předběžná registrace byla zrušena.');}
    catch(error){if(getCurrentUser()===user)setReservationFormStatus('error',formatApiError(error));}finally{setButtonBusy(button,false);}
  }

  async function loadServerPlannerDraft(){
    try{
      const payload=await apiRequest('/api/planner-draft');
      return {available:true,draft:validatePlannerHandoff(payload?.draft)};
    }catch(error){if(isAuthorizationFailure(error))throw error;console.warn('Planner draft API unavailable',error);return {available:false,draft:null,error}}
  }

  // Default only while preparing a plan. Never substitute a different car on a submitted reservation.
  function plannerCar(requestedId){
    const {cars,reservation}=getData();
    const find=id=>id?cars.find(car=>String(car.id)===String(id)):null;
    return reservation?find(reservation.carId):find(requestedId)||selectPrimaryCar(cars);
  }
  function plannedCarId(){
    if(draftApplicable(editorDraft))return editorDraft.editor.carId;
    if(preliminary?.status==='active'&&!plannerHandoffApplied)return preliminary.preferences?.carId;
    return null;
  }
  function setPlannerCar(requestedId){
    const select=reservationForm?.elements.carId,car=plannerCar(requestedId);
    if(select){
      select.value=car?.id||'';
      select.dataset.previousCar=select.value;
    }
    return car;
  }
  function ensureSelectedReservationCar(){
    const id=reservationForm?.elements.carId?.value;
    return getData().cars.find(car=>String(car.id)===id)||null;
  }
  function renderCarSelect(){
    const select=$('[data-car-select]');if(!select)return;
    const data=getData(),selectedId=select.value,optional=!data.reservation&&!reservationState.registrationOpen;
    select.innerHTML=`<option value="">${optional?'Auto vyberu později':'Vyber auto z garáže'}</option>`+data.cars.map(c=>`<option value="${esc(c.id)}">${esc(c.nickname||c.model)} · ${esc(c.body)}</option>`).join('')+addCarOption;
    setPlannerCar(plannerModalMode&&selectedId?selectedId:plannedCarId());
    plannerExperience.sync();
  }

  function clampReservationNumber(value,min,max,fallback){const number=Math.trunc(Number(value));return Number.isFinite(number)?Math.max(min,Math.min(max,number)):fallback}
  function memberAccommodationKind(){return sleepSelect?.value==='Apartmán'?'apartment':sleepSelect?.value==='Chatka'?'cabin':sleepSelect?.value==='Stan'?'tent':null}
  function currentApprovedAccommodationOption(){
    const reservation=getData().reservation,snapshot=reservation?.accommodationSnapshot;if(reservation?.status!=='approved'||!snapshot?.optionId)return null;
    const configured=reservationState.accommodationOptions.find(option=>option.id===snapshot.optionId);
    if(configured)return {...configured,currentApproved:true,configurationMissing:false};
    return {...normalizeAccommodationOption({id:snapshot.optionId,eventId:reservation.eventId,name:snapshot.optionName||'Původní ubytování',kind:snapshot.kind,
      inventoryMode:'limited',unitsTotal:snapshot.unitCount,freeUnits:snapshot.unitCount,capacityPerUnit:snapshot.capacityPerUnit,
      unitPriceCzk:snapshot.unitPriceCzk,personPriceCzk:snapshot.personPriceCzk,beddingFeePerPersonCzk:snapshot.beddingFeePerPersonCzk,
      cityTaxPerPersonPerNightCzk:snapshot.cityTaxPerPersonPerNightCzk,active:false,soldOut:false,visual:snapshot.visual,photos:[]}),currentApproved:true,configurationMissing:true,approvedSnapshot:snapshot};
  }
  function currentPreliminaryAccommodationOption(){
    const preferences=preliminary?.status==='active'?preliminary.preferences:null;if(!preferences?.accommodationOptionId)return null;
    const configured=reservationState.accommodationOptions.find(option=>option.id===preferences.accommodationOptionId);if(configured)return configured;
    return normalizeAccommodationOption({id:preferences.accommodationOptionId,eventId:preliminary.eventId,name:'Dříve vybraná varianta už není dostupná',kind:preferences.accommodation==='Apartmán'?'apartment':preferences.accommodation==='Stan'?'tent':'cabin',inventoryMode:'limited',unitsTotal:0,freeUnits:0,capacityPerUnit:Math.max(1,preferences.accommodationUnits||preferences.crew||1),unitPriceCzk:0,active:false,soldOut:true,photos:[]});
  }
  function matchingAccommodationOptions(){
    const kind=memberAccommodationKind(),options=reservationState.accommodationOptions.filter(option=>option.active&&option.kind===kind),current=approvedChangeMode?currentApprovedAccommodationOption():plannerModalMode==='plan'?currentPreliminaryAccommodationOption():null;
    if(current?.kind===kind&&!options.some(option=>option.id===current.id))options.unshift(current);
    else if(current?.kind===kind){const index=options.findIndex(option=>option.id===current.id);options[index]={...options[index],currentApproved:true,configurationMissing:false}}
    return options;
  }
  function selectedAccommodationOption(){return matchingAccommodationOptions().find(option=>option.id===accommodationOptionSelect?.value)||null}
  function accommodationUnitCount(people,option){return option?Math.ceil(people/Math.max(1,numericValue(option.capacityPerUnit))):0}
  function numericValue(value){return Number(value||0)}
  function formStay(){return resolveStay({arrival:arrivalSelect.value,departure:reservationForm.elements.departure.value})}
  function reservationNights(){return formStay()?.nights??0}
  function priceAccommodation(option,people,nights=reservationNights()){
    const current=getData().reservation,stored=current?.accommodationSnapshot;
    if(approvedChangeMode&&stored&&option?.id===stored.optionId&&people===stored.peopleCount&&nights===stored.nights)return stored;
    const unitCount=accommodationUnitCount(people,option);
    const baseTotalCzk=unitCount*numericValue(option?.unitPriceCzk)*nights,personTotalCzk=(option?.nightlyMinPeople?Math.max(people,unitCount*option.nightlyMinPeople)*nights:people)*numericValue(option?.personPriceCzk),beddingTotalCzk=people*numericValue(option?.beddingFeePerPersonCzk),cityTaxTotalCzk=people*(nights+(option?.cityTaxBasis==='calendar_day'?1:0))*numericValue(option?.cityTaxPerPersonPerNightCzk);
    return {unitCount,nights,baseTotalCzk,personTotalCzk,beddingTotalCzk,cityTaxTotalCzk,totalCzk:baseTotalCzk+personTotalCzk+beddingTotalCzk+cityTaxTotalCzk};
  }
  function renderAccommodationOptionChoices(preferredId=''){
    if(!accommodationOptionSelect)return;
    const previous=preferredId||accommodationOptionSelect.value,options=matchingAccommodationOptions(),current=currentApprovedAccommodationOption();
    const prompt=options.length>1?'<option value="">Vyber konkrétní možnost</option>':'';
    accommodationOptionSelect.innerHTML=prompt+options.map(option=>{
      const availability=option.inventoryMode==='unlimited'?'bez omezení':option.soldOut?'VYPRODÁNO':`k dispozici: ${numericValue(option.freeUnits)}`,capacity=numericValue(option.capacityPerUnit),peopleWord=capacity===1?'osoba':capacity<=4?'osoby':'osob';
      const place=option.kind==='apartment'?'jeden apartmán':option.kind==='tent'?'jeden stan':'jednu chatku';
      const retainedCurrent=approvedChangeMode&&option.id===current?.id&&!approvedCurrentOptionReleased;
      const requestableSoldOut=option.active&&option.soldOut&&(approvedChangeMode||preliminaryMode());
      const disabled=!retainedCurrent&&(!option.active||(option.soldOut&&!requestableSoldOut));
      const stateCopy=option.configurationMissing?'PŮVODNÍ SCHVÁLENÁ VARIANTA':!option.active?'NYNÍ VYPNUTO · MŮŽEŠ PONECHAT':option.soldOut&&retainedCurrent?'AKTUÁLNÍ SCHVÁLENÁ VOLBA':requestableSoldOut?'VYPRODÁNO — LZE POŽÁDAT INDIVIDUÁLNĚ':availability;
      return `<option value="${esc(option.id)}" ${disabled?'disabled':''}>${esc(option.name)} · max. ${capacity} ${peopleWord} na ${place} · ${stateCopy}</option>`;
    }).join('');
    const preferred=options.find(option=>option.id===previous&&(!option.soldOut||(option.active&&(approvedChangeMode||preliminaryMode()))||(plannerModalMode==='plan'&&option.id===current?.id)||(approvedChangeMode&&option.id===current?.id&&!approvedCurrentOptionReleased)));
    if(preferred)accommodationOptionSelect.value=preferred.id;
    else if(options.length===1&&(!options[0].soldOut||preliminaryMode()))accommodationOptionSelect.value=options[0].id;
    else accommodationOptionSelect.value='';
    const oldNote=$('.reservation-current-option-note',accommodationOptionField);oldNote?.remove();
    if(current&&accommodationOptionSelect.value===current.id&&(!current.active||current.configurationMissing)){
      const note=document.createElement('small');note.className='reservation-current-option-note';note.textContent=current.configurationMissing?'Původní schválená varianta už není v aktuální nabídce. Můžeš ji ponechat při změně ostatních údajů; po přechodu jinam ji znovu nevybereš.':'Tato schválená varianta je nyní vypnutá. Můžeš ji ponechat, ale po přechodu jinam ji znovu nevybereš.';accommodationOptionField?.append(note);
      if(!approvedChangeMode)note.textContent='Dříve vybraná varianta už není v aktuální nabídce. Předběžnou registraci jsme nezměnili; před dalším uložením nebo odesláním vyber dostupnou variantu.';
    }
  }
  function renderAccommodationPreview(){
    if(!accommodationPreview||!accommodationAvailability)return;
    const option=selectedAccommodationOption(),visibleCrewLimit=Math.max(MAX_RESERVATION_CREW,Number(crewInput?.value)||MAX_RESERVATION_CREW),people=clampReservationNumber(accommodationUnitsInput?.value,1,visibleCrewLimit,1);
    if(!option){photoSlot?.replaceChildren();const available=matchingAccommodationOptions();accommodationPreview.hidden=true;accommodationPreview.innerHTML='';accommodationAvailability.textContent=available.length&&available.every(item=>item.soldOut)?'Všechny možnosti tohoto typu jsou vyprodané.':available.length?'Vyber konkrétní možnost ubytování.':'Pro tento event zatím není tento typ ubytování dostupný.';accommodationAvailability.classList.toggle('is-warning',true);return}
    const stored=option.approvedSnapshot,pricingPeople=option.configurationMissing&&stored?stored.peopleCount:people;
    const pricing=option.configurationMissing&&stored?{unitCount:stored.unitCount,nights:stored.nights,baseTotalCzk:stored.baseTotalCzk,personTotalCzk:stored.personTotalCzk,beddingTotalCzk:stored.beddingTotalCzk,cityTaxTotalCzk:stored.cityTaxTotalCzk,totalCzk:stored.totalCzk}:priceAccommodation(option,people),free=option.freeUnits,hasCapacity=option.inventoryMode==='unlimited'||free>=pricing.unitCount;
    accommodationAvailability.classList.toggle('is-warning',option.configurationMissing||!hasCapacity);
    const place=option.kind==='apartment'?'jeden apartmán':option.kind==='tent'?'jeden stan':'jednu chatku',capacity=numericValue(option.capacityPerUnit),peopleWord=capacity===1?'osoba':capacity<=4?'osoby':'osob';
    const availabilityCopy=option.configurationMissing
      ? 'Původní schválená varianta. Aktuální dostupnost nelze ověřit; při změně pobytu vyber možnost ze současné nabídky.'
      : option.inventoryMode==='unlimited'
      ? `Dostupné bez omezení · max. ${capacity} ${peopleWord} na ${place}.`
      : !hasCapacity?(approvedChangeMode?'Vyprodáno — můžeš poslat individuální žádost. Kapacitu tím neblokuješ.':'Pro tvoji posádku už není dostatek volné kapacity.'):free===1?'Zbývá poslední volná možnost.':free===2?'Zbývají poslední 2 možnosti.':`Aktuálně k dispozici: ${free}.`;
    accommodationAvailability.textContent=availabilityCopy;
    const rows=[
      [`${pricing.unitCount}× ${option.name} · ${pricing.nights} ${pricing.nights===1?'noc':'noci'}`,pricing.baseTotalCzk],
      ['Poplatek za osoby',pricing.personTotalCzk],
      ['Povlečení',pricing.beddingTotalCzk],
      [option.cityTaxBasis==='calendar_day'?'Místní poplatek · včetně dne odjezdu':'Místní poplatek',pricing.cityTaxTotalCzk],
    ].filter(([,value])=>value>0);
    const detailOpen=$('[data-reservation-price-details]',accommodationPreview)?.open===true;
    accommodationPreview.hidden=false;
    const photos=accommodationPhotos(option);
    const pricingLabel=option.configurationMissing?'Původní schválená cena':'Orientačně celkem';
    const minimum=option.nightlyMinPeople;
    const allocation=pricing.unitCount>1?allocationLabel(pricingPeople,pricing.unitCount):
      minimum>pricingPeople?`Cena za noc je jako pro ${peopleText(minimum)}. Povlečení a místní poplatek platíš jen za ubytované hosty.`:'';
    photoSlot.innerHTML=`<button class="accommodation-gallery-trigger" data-member-accommodation-gallery type="button">${accommodationVisualMarkup(option,{apiBaseUrl,nights:pricing.nights,className:'accommodation-visual--compact member-accommodation-preview'})}${accommodationGalleryCue(photos.length)}</button>`;
    accommodationPreview.innerHTML=`<div class="reservation-price-head"><span>${pricingPeople} ${pricingPeople===1?'osoba':pricingPeople<=4?'osoby':'osob'} · ${pricing.unitCount}× ${esc(option.name)}</span></div>${allocation?`<p data-unit-allocation>${esc(allocation)}</p>`:''}<div class="reservation-price-estimate"><span>${pricingLabel}</span><b>${esc(formatCzk(pricing.totalCzk))}</b></div><details class="reservation-price-details" data-reservation-price-details><summary><span class="price-detail-show">+ Detail ceny</span><span class="price-detail-hide">− Skrýt detail</span></summary><div class="reservation-price-breakdown">${rows.map(([label,value])=>`<div><span>${esc(label)}</span><b>${esc(formatCzk(value))}</b></div>`).join('')}<div class="reservation-price-total"><strong>Celkem</strong><b>${esc(formatCzk(pricing.totalCzk))}</b></div><small>${option.configurationMissing?'Cena vychází z uloženého schváleného snapshotu.':'Konečnou cenu ověříme při odeslání registrace.'}</small></div></details>`;
    bindAccommodationVisualFallbacks(photoSlot);
    bindAccommodationGalleryTrigger($('[data-member-accommodation-gallery]',photoSlot),option,{apiBaseUrl});
    const priceDetails=$('[data-reservation-price-details]',accommodationPreview);if(priceDetails)priceDetails.open=detailOpen;
  }
  function syncMemberSleep(source='form'){
    queueMicrotask(renderAdmissionSummary);
    if(!reservationForm||!arrivalSelect||!sleepField||!crewInput||!accommodationUnitsInput||!sleepSelect||!accommodationOptionSelect)return;
    if(arrivalSelect.value==='Jen na otočku')reservationForm.elements.departure.value='Stejný den';
    if(arrivalSelect.value==='Sobota')reservationForm.elements.departure.value='Neděle';
    const data=getData(),editable=reservationFormIsEditable(),dayPass=arrivalSelect.value==='Jen na otočku',rawCrew=Number(crewInput.value),aboveLimit=Number.isInteger(rawCrew)&&rawCrew>MAX_RESERVATION_CREW;
    let crew=aboveLimit?rawCrew:clampReservationNumber(crewInput.value,1,MAX_RESERVATION_CREW,1);
    if(!aboveLimit)crewInput.value=String(crew);
    crewInput.setCustomValidity(aboveLimit?`Posádka může mít nejvýše ${MAX_RESERVATION_CREW} osob.`:'');
    const legacyCrewWarning=$('[data-legacy-crew-warning]',reservationForm);
    if(legacyCrewWarning){
      legacyCrewWarning.hidden=!aboveLimit;
      legacyCrewWarning.textContent=data.reservation?.crew>MAX_RESERVATION_CREW
        ? `Tato starší registrace má ${rawCrew} osob. Před uložením sniž posádku nejvýše na ${MAX_RESERVATION_CREW}.`
        : `Posádka může mít nejvýše ${MAX_RESERVATION_CREW} osob.`;
    }
    sleepField.hidden=dayPass;if(dayPass)sleepSelect.value='Bez ubytování';
    if(campNotice)campNotice.hidden=!ownTent();
    const withoutAccommodation=dayPass||ownTent()||sleepSelect.value==='Bez ubytování';
    if(source==='accommodation')renderAccommodationOptionChoices();
    accommodationUnitsInput.value=String(withoutAccommodation?0:crew);
    const options=matchingAccommodationOptions(),singleUsableOption=options.length===1&&!options[0].soldOut;
    if(accommodationOptionField)accommodationOptionField.hidden=withoutAccommodation||singleUsableOption;
    if(accommodationOptionLabel)accommodationOptionLabel.textContent=sleepSelect.value==='Apartmán'?'Typ apartmánu':sleepSelect.value==='Chatka'?'Typ chatky':'Typ stanu';
    accommodationOptionSelect.disabled=withoutAccommodation||!editable||!options.length;
    if(withoutAccommodation){photoSlot?.replaceChildren();accommodationOptionSelect.value='';if(accommodationPreview)accommodationPreview.hidden=true;if(accommodationAvailability)accommodationAvailability.textContent='';renderChangePlannerRecap();plannerExperience.sync();return}
    renderAccommodationPreview();renderChangePlannerRecap();plannerExperience.sync();
  }
  function quotedAdmission(){
    const reservation=getData().reservation;
    if(reservation?.status==='approved')return reservation.admissionCzk??0;
    return reservation ? reservation.admissionCzk : reservationState.event?.admissionRegisteredCzk;
  }
  function renderAdmissionSummary(){
    if(!reservationForm)return;
    let box=reservationForm.querySelector('[data-admission-summary]');if(!box){box=document.createElement('p');box.dataset.admissionSummary='';box.setAttribute('aria-live','polite');reservationForm.querySelector('[data-reservation-submit]')?.before(box)}
    const admission=quotedAdmission();
    const option=selectedAccommodationOption(),people=Number(accommodationUnitsInput?.value||0),without=arrivalSelect?.value==='Jen na otočku'||ownTent()||sleepSelect?.value==='Bez ubytování';
    const services=without?0:option&&people?priceAccommodation(option,people).totalCzk:null;
    box.textContent=admission==null?'Vstupné za auto zatím není nastavené. Nejde o nulovou cenu.':`Vstupné za auto: ${formatCzk(admission)}. `+(services==null?'Cenu ubytování doplní zvolená varianta.':`Ubytování a služby: ${formatCzk(services)}. Celkem: ${formatCzk(admission+services+(getData().reservation?.status==='approved'?Number(getData().reservation.mealTotalCzk||0):0))}.`);
    if(ownTent())box.append(' Stan platíš na místě přímo kempu.');

  }
  function reservationFormIsEditable(reservation=getData().reservation){
    return !reservation?true:reservation.status==='approved'?approvedChangeMode&&reservation.request?.status!=='pending':reservationState.registrationOpen;
  }
  function setReservationFormStatus(type='',message=''){
    const panel=$('[data-reservation-form-status]');if(!panel)return;
    panel.hidden=!message;panel.dataset.state=message?type:'';panel.textContent=message||'';
    if(message&&type==='error')panel.setAttribute('role','alert');else panel.setAttribute('role','status');
    if(message)queueMicrotask(()=>panel.focus({preventScroll:false}));
  }
  function prefillApprovedReservation(reservation){
    if(!reservationForm||!reservation)return;
    setPlannerCar(reservation.carId);
    reservationForm.elements.departure.value=resolveStay(reservation)?.departure||'';
    if(reservationForm.elements.arrival)reservationForm.elements.arrival.value=reservation.arrival||'Pátek';
    if(reservationForm.elements.crew)reservationForm.elements.crew.value=reservation.crew||2;
    if(reservationForm.elements.sleep)reservationForm.elements.sleep.value=reservation.sleep||'Chatka';
    if(reservationForm.elements.accommodationUnits)reservationForm.elements.accommodationUnits.value=reservation.accommodationUnits??0;
    renderAccommodationOptionChoices(reservation.accommodationSnapshot?.optionId||'');
    if(reservationForm.elements.showshine)reservationForm.elements.showshine.value=reservation.showshine||'Ne';
    if(reservationForm.elements.note)reservationForm.elements.note.value=reservation.note||'';
    syncMemberSleep();
  }
  function changePlannerFingerprint(){
    if(!reservationForm)return '';
    return JSON.stringify({carId:reservationForm.elements.carId?.value||'',arrival:arrivalSelect?.value||'',departure:reservationForm.elements.departure.value,crew:crewInput?.value||'',sleep:sleepSelect?.value||'',option:accommodationOptionSelect?.value||'',units:accommodationUnitsInput?.value||'',showshine:reservationForm.elements.showshine?.value||'',crewDetails:reservationForm.elements.preliminaryCrewDetails?.value||'',note:reservationForm.elements.note?.value||''});
  }
  function renderChangePlannerRecap(){
    if(!changeRecap||!plannerModalMode)return;
    const option=selectedAccommodationOption(),crew=Number(crewInput?.value||0),arrival=arrivalSelect?.value||'—',show=reservationForm?.elements?.showshine?.value||'—';
    changeRecap.textContent=`${formStay()?.arrival||arrival} → ${formStay()?.departure||'vyber odjezd'} · ${option?.name||sleepSelect?.value||'Bez ubytování'} · ${crew} ${crew===1?'osoba':crew>=2&&crew<=4?'osoby':'osob'} · Show & Shine: ${show}`;
    if(changePrice){const people=Number(accommodationUnitsInput?.value||0),price=option&&people>0?option.configurationMissing?option.approvedSnapshot:priceAccommodation(option,people):null;changePrice.textContent=price?`${option.configurationMissing?'Původní schválená cena':'Ubytování cca'} ${formatCzk(price.totalCzk)}`:'Bez ceny ubytování'}
  }
  function changePlannerDirty(){return !!plannerModalMode&&changePlannerFingerprint()!==changeModalBaseline}
  function restoreReservationFormHome(){if(reservationForm&&reservationFormHome.parentNode)reservationFormHome.parentNode.insertBefore(reservationForm,reservationFormHome.nextSibling)}
  function closeChangePlanner({force=false,render=true,restoreFocus=true,restoreScroll=true}={}){
    if(!changeModal||changeModal.hidden)return true;
    if(!force&&changePlannerDirty()){rememberEditorDraft();if(!draftStoredLocally&&!window.confirm('Koncept není uložený v tomto prohlížeči. Opravdu zavřít Planner?'))return false;void flushEditorDraft()}
    changeModal.hidden=true;document.documentElement.classList.remove('reservation-change-planner-open');document.body.classList.remove('reservation-change-planner-open');
    restoreReservationFormHome();approvedChangeMode=false;plannerModalMode='';delete changeModal.dataset.plannerMode;approvedCurrentOptionReleased=false;setReservationFormStatus();const bottomClose=$('[data-member-planner-close]');if(bottomClose)bottomClose.hidden=true;
    if(render)renderReservation();
    const {x,y}=changeModalScroll;if(restoreScroll)requestAnimationFrame(()=>window.scrollTo({left:x,top:y,behavior:'auto'}));
    // The summary is rebuilt on render, so restore focus on the new car tile.
    const target=changeModalRestoreFocus?.matches?.('[data-registration-car-action]')?($('[data-registration-car-action]')||planOpen):changeModalRestoreFocus;
    changeModalRestoreFocus=null;
    if(restoreFocus&&target?.isConnected)requestAnimationFrame(()=>target.focus({preventScroll:true}));
    return true;
  }
  function focusPlannerModalStart(){requestAnimationFrame(()=>changeModal?.querySelector('[data-member-planner-title]')?.focus({preventScroll:true}))}
  function configurePlannerModal(mode){
    plannerModalMode=mode;approvedChangeMode=mode==='change';changeModal.dataset.plannerMode=mode;
    const kicker=$('[data-member-planner-kicker]'),title=$('[data-member-planner-title]'),copy=$('[data-member-planner-copy]'),label=$('[data-member-planner-recap-label]'),close=changeModal.querySelector('.member-modal-close'),bottomClose=$('[data-member-planner-close]');if(close)close.setAttribute('aria-label','Zavřít Planner');if(bottomClose)bottomClose.hidden=false;
    const admissionSlot=changeModal.querySelector('[data-planner-admission]');
    if(admissionSlot)admissionSlot.innerHTML=admissionInfoMarkup(reservationState.event,getData().reservation);
    plannerExperience.setMode(mode);
    if(mode==='change'){kicker.textContent='NÁVRH ZMĚNY';title.textContent='Upravit registraci';copy.textContent='Připrav změnu své registrace. Platné údaje zůstanou beze změny až do rozhodnutí United týmu.';label.textContent='NAVRHOVANÁ ZMĚNA';return}
    kicker.textContent=reservationState.registrationOpen?'REGISTRACE':'PŘEDBĚŽNÁ REGISTRACE';label.textContent='SOUHRN REGISTRACE';
    title.textContent=preliminary?.status==='active'?'Upravit registraci':'Registrace na sraz';
    if(reservationState.registrationOpen&&preliminary?.status==='active')copy.textContent='Zkontroluj aktuální nabídku a svou předběžnou registraci výslovně odešli ke schválení.';
    else if(reservationState.registrationOpen)copy.textContent='Vyber pobyt, posádku, ubytování a Show & Shine. Potom registraci odešli ke schválení.';
    else if(preliminary?.status==='active')copy.textContent='Uprav svůj uložený plán a změny výslovně potvrď.';
    else copy.textContent='Vyber pobyt, posádku, ubytování a Show & Shine. Plán uložíme jako předběžnou registraci.';
  }
  function openChangePlanner(trigger){
    const reservation=getData().reservation;if(!changeModal||!changeHost||!reservationForm||reservation?.status!=='approved'||reservation.request?.status==='pending')return;
    changeModalRestoreFocus=trigger||document.activeElement;changeModalScroll={x:window.scrollX,y:window.scrollY};approvedCurrentOptionReleased=false;configurePlannerModal('change');setReservationFormStatus();
    prefillApprovedReservation(reservation);restoreEditorDraft(editorDraft);renderReservation();changeHost.append(reservationForm);changeModal.hidden=false;document.documentElement.classList.add('reservation-change-planner-open');document.body.classList.add('reservation-change-planner-open');
    renderChangePlannerRecap();changeModalBaseline=changePlannerFingerprint();focusPlannerModalStart();
  }
  function openPlanPlanner(trigger,{useHandoff=false}={}){
    if(!changeModal||!changeHost||!reservationForm||getData().reservation)return;
    if(!reservationState.registrationOpen&&!preliminaryEnabled)return;
    changeModalRestoreFocus=trigger?.closest?.('[data-reservation-section]')?trigger:planOpen||trigger||document.activeElement;changeModalScroll={x:window.scrollX,y:window.scrollY};approvedCurrentOptionReleased=false;configurePlannerModal('plan');setReservationFormStatus();
    if(useHandoff)applyPlannerHandoffToForm({navigate:false,replacePreliminary:true});
    else if(!restoreEditorDraft(editorDraft)){
      if(preliminary?.status==='active'){preliminaryApplied=false;applyPreliminary()}
      else setPlannerCar();
    }
    renderReservation();changeHost.append(reservationForm);reservationForm.hidden=false;changeModal.hidden=false;document.documentElement.classList.add('reservation-change-planner-open');document.body.classList.add('reservation-change-planner-open');
    renderChangePlannerRecap();changeModalBaseline=changePlannerFingerprint();focusPlannerModalStart();
  }
  function trapChangePlannerFocus(event){
    if(changeModal?.hidden||event.key!=='Tab')return;
    const focusable=[...changeModal.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(element=>element.getClientRects().length);
    if(!focusable.length)return;const first=focusable[0],last=focusable.at(-1);
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
  }

  function plannerReservationWindowState(){
    if(reservationState.registrationOpen)return 'open';
    const event=reservationState.event||{},openAt=Date.parse(event.registrationOpenAt||event.registration_open_at||''),closeAt=Date.parse(event.registrationCloseAt||event.registration_close_at||''),now=Date.now();
    if(Number.isFinite(openAt)&&now<openAt)return 'upcoming';
    if(Number.isFinite(closeAt)&&now>closeAt)return 'ended';
    return 'unavailable';
  }
  function isPlannerWaitingState(){const data=getData();return Boolean(activePlannerHandoff&&!reservationState.registrationOpen&&!data.reservation&&!preliminaryMode()&&preliminary?.status!=='active')}
  function renderPlannerHandoffRecap(container,handoff){
    if(!container)return;
    const handoffOption=reservationState.accommodationOptions.find(option=>option.id===handoff.accommodationOptionId),optionName=handoffOption?.name||handoff.accommodation;
    const units=handoff.accommodationUnits,accommodation=units?`${optionName} / ${units} ${units===1?'osoba':units<=4?'osoby':'osob'}`:handoff.accommodation;
    const crew=`${handoff.crew} ${handoff.crew===1?'osoba':handoff.crew<=4?'osoby':'osob'}`;
    const stay=handoff.arrival==='Jen na otočku'?handoff.arrival:`${handoff.arrival} → ${handoff.departure} · ${handoff.nights} ${handoff.nights===1?'noc':'noci'}`;
    container.replaceChildren(...[stay,accommodation,crew,`Show & Shine: ${handoff.showShine}`].map(value=>{const chip=document.createElement('span');chip.textContent=value;return chip}));
  }
  function renderPlannerHandoff(){
    const data=getData(),banner=$('[data-planner-handoff]'),section=$('[data-reservation-section]'),workbench=$('[data-reservation-workbench]');if(!banner)return;
    const waiting=isPlannerWaitingState(),activePlan=preliminary?.status==='active';section?.classList.toggle('is-planner-waiting',false);section?.classList.toggle('is-planner-car-required',false);if(workbench)workbench.hidden=false;
    // The selection recap and primary action live in the one registration card.
    // Only a deliberate conflict decision needs its own secondary disclosure.
    if(!activePlan||!activePlannerHandoff||data.reservation){banner.hidden=true;return}
    if(!activePlannerHandoff||data.reservation){banner.hidden=true;banner.classList.remove('is-waiting');return}
    const closed=!reservationState.registrationOpen,title=$('[data-planner-handoff-title]'),copy=$('[data-planner-handoff-copy]'),recap=$('[data-planner-handoff-recap]'),next=$('[data-planner-handoff-next]'),continueButton=$('[data-planner-handoff-continue]'),nextCopy=$('[data-planner-handoff-next-copy]'),decision=$('[data-planner-handoff-decision]'),approved=$('[data-planner-handoff-approved]');
    banner.hidden=false;
    banner.classList.toggle('is-waiting',waiting);banner.dataset.reservationWindow=plannerReservationWindowState();
    if(activePlan){title.textContent='Weekend Planner obsahuje nový návrh.';copy.textContent='Uloženou předběžnou registraci jsme nepřepsali. Otevři ji, nebo výslovně načti nové údaje a až potom změny ulož.'}
    else if(waiting){title.textContent='Uložení předběžné registrace teď není dostupné.';copy.textContent='Výběr z Weekend Planneru jsme zachovali jako draft, ale není uloženou předběžnou registrací. Tento event nyní její ukládání nepovoluje.'}
    else if(closed){title.textContent='DOKONČI PŘEDBĚŽNOU REGISTRACI';copy.textContent=''}
    else{title.textContent='Výběr z Weekend Planneru máme.';copy.textContent='Údaje jsme předvyplnili. Zkontroluj aktuální nabídku a registraci výslovně odešli.'}
    renderPlannerHandoffRecap(recap,activePlannerHandoff);if(recap?.parentElement)recap.parentElement.hidden=!!data.reservation;
    next.hidden=activePlan||(!waiting&&!preliminaryMode()&&!reservationState.registrationOpen);continueButton.disabled=waiting;continueButton.setAttribute('aria-disabled',String(waiting));continueButton.innerHTML='Pokračovat <span>→</span>';nextCopy.textContent='';
    decision.hidden=!activePlan;if(activePlan){decision.querySelector('strong').textContent='Už máš uloženou předběžnou registraci.';decision.querySelector('p').textContent='Chceš ji otevřít, nebo ji výslovně nahradit tímto novým výběrem?';$('[data-planner-handoff-use]').innerHTML='Použít nový výběr <span>→</span>';$('[data-planner-handoff-keep]').textContent='Otevřít předběžnou registraci'}
    approved.hidden=closed||!(plannerHandoffApplied&&data.reservation?.status==='approved');
  }
  function applyPlannerHandoffToForm({navigate=true,replacePreliminary=false}={}){
    if(preliminary?.status==='active'&&!getData().reservation&&!replacePreliminary)return;
    const data=getData(),handoff=activePlannerHandoff;if(!handoff||!reservationForm)return;
    reservationForm.elements.departure.value=handoff.departure;
    if(reservationForm.elements.arrival)reservationForm.elements.arrival.value=handoff.arrival;
    if(reservationForm.elements.crew)reservationForm.elements.crew.value=handoff.crew;
    if(reservationForm.elements.sleep)reservationForm.elements.sleep.value=handoff.arrival==='Jen na otočku'?'Bez ubytování':handoff.accommodation;
    if(reservationForm.elements.accommodationUnits)reservationForm.elements.accommodationUnits.value=handoff.accommodationUnits;
    renderAccommodationOptionChoices(handoff.accommodationOptionId||'');
    if(reservationForm.elements.showshine)reservationForm.elements.showshine.value=handoff.showShine;
    setPlannerCar();
    syncMemberSleep();
    plannerHandoffApplied=true;plannerHandoffChoice='applied';if(navigate)openSection('reservation');if(data.reservation)renderPlannerHandoff();else if(plannerModalMode!=='plan')renderReservation();
  }
  function clearPlannerHandoff(){
    if(activePlannerHandoff?.draftId){try{localStorage.removeItem(`${plannerHandoffPrefix}${activePlannerHandoff.draftId}`)}catch(error){console.debug('Weekend Planner handoff could not be removed.',error)}}
    const url=new URL(window.location.href),fragment=new URLSearchParams(url.hash.replace(/^#/,''));url.searchParams.delete('draft');fragment.delete('handoff');url.hash=fragment.toString()?`#${fragment}`:'';
    try{history.replaceState(null,'',`${url.pathname}${url.search}${url.hash}`)}catch(error){console.debug('Weekend Planner address cleanup is unavailable.',error)}
    pendingPlannerHandoffId='';plannerHandoffMemory=null;activePlannerHandoff=null;plannerHandoffChoice='none';plannerHandoffApplied=false;renderPlannerHandoff();
  }
  async function clearPlannerDraftAfterPlanSave(){
    await clearEditorDraft();
    const eventId=preliminary?.eventId||reservationState.event?.id;clearPlannerHandoff();clearLegacyPlannerDraft();if(!eventId)return;
    try{await apiRequest(`/api/planner-draft?eventId=${encodeURIComponent(eventId)}`,{method:'DELETE'})}catch(error){console.warn('Saved Planner draft cleanup is unavailable.',error)}
  }
  function clearLegacyPlannerDraft(){
    try{localStorage.removeItem(plannerDraftKey);localStorage.removeItem('e36UnitedReservationDraftV20')}catch(error){console.debug('Starší Weekend Planner draft se nepodařilo odstranit.',error)}
    legacyPlannerDraftApplied=false;
  }

  const reservationStatusNames={pending:'Registrace čeká na schválení',approved:'Tvoje účast je potvrzená',rejected:'Registrace nebyla schválena',cancelled:'Registrace byla zrušena'};
  const reservationStatusLoudNames={pending:'REGISTRACE ČEKÁ NA SCHVÁLENÍ.',approved:'Registrace na sraz je schválená.',rejected:'REGISTRACE NEBYLA SCHVÁLENA.',cancelled:'REGISTRACE BYLA ZRUŠENA.'};
  const reservationStatusSymbols={pending:'◷',approved:'✓',rejected:'×',cancelled:'—'};
  function setReservationCardStatus(status){
    const key=status==='preliminary'?'preliminary':reservationStatusNames[status]?status:'none';
    const elements=[$('.reservation-status-card'),$('.reservation-unified-card'),$('[data-reservation-card]'),$('[data-reservation-overview-card]'),$('.reservation-mini'),$('[data-reservation-nav-status]')].filter(Boolean);
    for(const element of elements){for(const value of [...Object.keys(reservationStatusNames),'preliminary','none'])element.classList.remove(`is-status-${value}`);element.classList.add(`is-status-${key}`)}
    const view=reservationStatusPresentation(getData().reservation,{plan:status==='preliminary',draft:Boolean(draftApplicable(editorDraft)||activePlannerHandoff),open:reservationState.registrationOpen||preliminaryEnabled});
    const navStatus=$('[data-reservation-nav-status]');if(navStatus){navStatus.dataset.tone=view.tone;navStatus.title=view.label;navStatus.textContent=`${view.symbol} ${view.label}`;if(view.payment){const payment=document.createElement(view.payment==='Nedoplatek'?'a':'span');if(view.payment==='Nedoplatek'){payment.href='member.html?section=payments&payment=sraz';payment.dataset.tripPaymentLink=''}payment.dataset.tone=view.paymentTone;payment.textContent=view.payment;navStatus.append(payment)}}
    const paymentState=$('[data-reservation-payment-state]');if(paymentState){
      paymentState.hidden=!view.payment;paymentState.replaceChildren();const settled=['paid','not_required'].includes(getData().reservation?.payment?.status),label=view.payment==='Nedoplatek'?'Evidujeme nedoplatek':view.payment==='Přeplatek'?'Evidujeme přeplatek':settled&&['Zaplaceno','Bez platby'].includes(view.payment)?'Vše v pořádku':view.payment;
      if(view.payment){const link=document.createElement('a');link.href='member.html?section=payments&payment=sraz';link.dataset.tripPaymentLink='';link.textContent=label;paymentState.append(link)}paymentState.dataset.tone=view.paymentTone||'neutral';
    }
  }
  function reservationDescription(reservation){
    if(!reservation)return reservationState.message||(reservationState.registrationOpen?'':'');
    if(reservation.status==='rejected'||reservation.status==='cancelled')return '';
    if(reservation.cancellationPending)return reservation.status==='approved'?'Do rozhodnutí zůstává původní rezervace platná.':'Registrace zatím není potvrzená.';
    return {pending:reservation.changePending?'Změna registrace čeká na schválení. Do té doby nic nedoplácej.':'Registraci kontroluje United tým.',approved:reservation.changePending?'Změna registrace čeká na schválení. Do té doby nic nedoplácej.':''}[reservation.status]||'';
  }
  function renderReservationCarPhoto(reservation){
    const hero=$('[data-reservation-summary] [data-reservation-car-hero]');if(!hero)return;
    const car=plannerCar(reservation?.carId||plannedCarId());
    const photo=car?.photos?.[0];
    if(!photo?.id){hero.hidden=true;hero.replaceChildren();delete hero.dataset.photoId;delete hero.dataset.loading;return}
    const photoId=String(photo.id);
    if(hero.dataset.photoId===photoId&&!hero.hidden&&hasPrivateCarPhotoUrl(photoId))return;
    if(hero.dataset.photoId===photoId&&hero.dataset.loading==='true')return;
    hero.hidden=true;hero.replaceChildren();hero.dataset.photoId=photoId;hero.dataset.loading='true';
    const img=document.createElement('img');img.alt='';img.decoding='async';hero.append(img);
    void (async()=>{
      try{
        img.src=await getPrivateCarPhotoUrl(photoId);await img.decode();
        if(!hero.isConnected||hero.dataset.photoId!==photoId)return;
        hero.hidden=false;
      }catch(error){if(hero.dataset.photoId===photoId){hero.hidden=true;hero.replaceChildren()}console.warn('Reservation car photo unavailable',photoId,error)}
      finally{if(hero.dataset.photoId===photoId)delete hero.dataset.loading}
    })();
  }
  function renderReservationFormCopy(reservation){
    const kicker=$('[data-reservation-form-kicker]'),title=$('[data-reservation-form-title]');if(!kicker||!title)return;
    if(reservation&&approvedChangeMode){kicker.textContent='ŽÁDOST O ZMĚNU REGISTRACE';title.textContent='Navrhni nové údaje';return}
    if(!reservation&&plannerModalMode==='plan'&&!reservationState.registrationOpen){kicker.textContent='PŘEDBĚŽNÁ REGISTRACE';title.textContent=preliminary?.status==='active'?'Uprav předběžnou registraci':'Registrace na sraz';return}
    if(!reservation&&plannerModalMode==='plan'&&preliminary?.status==='active'){kicker.textContent='AKTUÁLNÍ NABÍDKA';title.textContent='Zkontroluj a potvrď registraci';return}
    if(reservation){kicker.textContent='TVOJE REGISTRACE';title.textContent='Ubytování a cena';return}
    if(reservationState.registrationOpen){kicker.textContent='REGISTRACE';title.textContent='Registrace na sraz';return}
    kicker.textContent='WEEKEND PLANNER';title.textContent='Tvoje registrace';
  }
  function renderSavedReservationPrice(reservation){
    const container=$('[data-reservation-saved-price]');if(!container)return;
    const snapshot=reservation?.accommodationSnapshot;
    if(!snapshot||reservationFormIsEditable(reservation)){container.hidden=true;container.innerHTML='';return}
    const rows=[
      [`${snapshot.unitCount}× ${snapshot.optionName} · ${snapshot.nights} ${snapshot.nights===1?'noc':'noci'}`,snapshot.baseTotalCzk],
      ['Poplatek za osoby',snapshot.personTotalCzk],
      ['Povlečení',snapshot.beddingTotalCzk],
      ['Místní poplatek',snapshot.cityTaxTotalCzk],
    ].filter(([,value])=>value>0);
    const liveOption=reservationState.accommodationOptions.find(option=>option.id===snapshot.optionId),mediaOption={...snapshot,...liveOption,id:snapshot.optionId,name:snapshot.optionName,visual:liveOption?.visual||snapshot.visual,photos:liveOption?.photos||[]},photos=accommodationPhotos(mediaOption);
    container.hidden=false;
    container.innerHTML=`<button class="accommodation-gallery-trigger" data-member-accommodation-gallery type="button">${accommodationVisualMarkup(mediaOption,{apiBaseUrl,nights:snapshot.nights,className:'accommodation-visual--compact member-saved-accommodation-visual'})}${accommodationGalleryCue(photos.length)}</button><div class="reservation-saved-price-head"><span>UBYTOVÁNÍ A CENA</span><b>${esc(peopleText(snapshot.peopleCount))} · ${esc(snapshot.unitCount)}× ${esc(snapshot.optionName)}</b><strong>${esc(formatCzk(snapshot.totalCzk))}</strong></div><details class="reservation-saved-price-details"><summary>Rozpis ceny <span aria-hidden="true">＋</span></summary><div>${rows.map(([label,value])=>`<small><span>${esc(label)}</span><b>${esc(formatCzk(value))}</b></small>`).join('')}<strong><span>CELKEM</span><b>${esc(formatCzk(snapshot.totalCzk))}</b></strong></div></details>`;bindAccommodationVisualFallbacks(container);bindAccommodationGalleryTrigger($('[data-member-accommodation-gallery]',container),mediaOption,{apiBaseUrl});
  }
  function requestValue(value){return value==null||value===''?'—':String(value)}
  function renderReservationRequest(reservation){
    const request=reservation?.request,status=$('[data-reservation-request-status]'),memberComment=$('[data-reservation-member-comment]'),actions=$('[data-reservation-member-actions]'),cancelPanel=$('[data-cancel-request]');
    const pending=reservation?.changePending||reservation?.cancellationPending;
    const acknowledgeable=request?.type==='change'&&['approved','rejected'].includes(request?.status),acknowledged=acknowledgeable&&!!request.memberAcknowledgedAt,visible=!!request&&!acknowledged;
    const generalNote=reservation?.memberComment?.trim()||'';
    const teamNote=request?.adminComment?.trim()||'';
    if(status){
      status.hidden=!visible;
      status.replaceChildren();
      if(visible){
        const {proposed}=request,cancellation=request.type==='cancellation';
        const approved=request.status==='approved',rejected=request.status==='rejected';
        const title=approved?'Žádost byla schválena':rejected?'Žádost o '+(cancellation?'zrušení':'změnu')+' byla zamítnuta':'Žádost čeká na rozhodnutí';
        const label=cancellation?'ŽÁDOST O ZRUŠENÍ':acknowledgeable?'ZMĚNA REZERVACE':'ŽÁDOST O ZMĚNU';
        const stay=[proposed?.arrival,proposed?.departure].filter(Boolean).join(' → ');
        const crew=proposed?.crew?peopleText(proposed.crew):'';
        const message=teamNote||(acknowledgeable?generalNote:'');
        status.dataset.decision=request.status;
        status.innerHTML=`
          <span class="member-kicker">${label}</span>
          <strong>${title}</strong>
          ${rejected&&reservation.status==='approved'?'<p>Původní schválená registrace zůstává beze změny.</p>':''}
          ${proposed&&!cancellation?`<dl>
            <div><dt>Pobyt</dt><dd>${esc(requestValue([stay,crew].filter(Boolean).join(' · ')))}</dd></div>
            <div><dt>Ubytování</dt><dd>${esc(requestValue(proposed.accommodationSnapshot?.optionName||proposed.accommodation))}</dd></div>
            <div><dt>${approved?'Výsledná cena':'Navržená cena'}</dt><dd>${proposed.amountDueCzk==null?'—':esc(formatCzk(proposed.amountDueCzk))}</dd></div>
          </dl>`:''}
          ${request.memberNote?`<p><b>Tvoje zpráva:</b> ${esc(request.memberNote)}</p>`:''}
          ${message||acknowledgeable?`<div class="reservation-message-row">
            ${message?`<p class="reservation-admin-comment"><b>Zpráva od United týmu</b>${esc(message)}</p>`:''}
            ${acknowledgeable?'<button class="member-primary member-primary--compact" data-reservation-request-acknowledge type="button">Potvrdit přečtení</button>':''}
          </div>`:''}`;
      }
    }
    if(memberComment){
      memberComment.hidden=!generalNote||(visible&&(acknowledgeable||generalNote===teamNote));
      memberComment.innerHTML=memberComment.hidden?'':`<span class="member-kicker">ZPRÁVA OD UNITED TÝMU</span><p>${esc(generalNote)}</p>`;
    }
    if(actions){actions.hidden=approvedChangeMode||!reservation||!['pending','approved'].includes(reservation.status)||pending;actions.querySelector('[data-request-change]').hidden=reservation?.status!=='approved'}
    if(cancelPanel&&(pending||actions?.hidden))cancelPanel.hidden=true;
  }
  async function acknowledgeChangeDecision(){
    const data=getData(),request=data.reservation?.request,button=$('[data-reservation-request-acknowledge]');
    if(!data.reservation||request?.type!=='change'||!['approved','rejected'].includes(request.status)||request.memberAcknowledgedAt||button?.disabled)return;
    setButtonBusy(button,true,'Ukládám…');
    try{const payload=await apiRequest(`/api/reservations/${encodeURIComponent(data.reservation.id)}/requests/${encodeURIComponent(request.id)}/acknowledge`,{method:'POST'});setReservation(normalizeReservation({...data.reservation,request:payload.request}));renderReservation();toast(payload.message||'Potvrzení bylo uloženo.')}
    catch(error){const message=formatApiError(error);console.error('Reservation request acknowledgement failed',error);setReservationFormStatus('error',message);toast(message)}
    finally{if(button?.isConnected)setButtonBusy(button,false)}
  }
  function setCarMenu(open,{focus=true}={}){
    const wrap=reservationCarChoiceRoot,trigger=$('[data-registration-car-action]',wrap);
    const select=$('[data-reservation-car-select]',wrap),reservation=getData().reservation;
    if(!trigger||!reservation)return;
    editingCarFor=open?reservation.id:null;
    trigger.hidden=open;
    trigger.setAttribute('aria-expanded',String(open));
    $('[data-reservation-car-menu]',wrap).hidden=!open;
    select.value=reservation.carId||'';
    select.dataset.previousCar=select.value;
    select.removeAttribute('aria-invalid');
    $('[data-reservation-car-choice-error]',wrap).hidden=true;
    if(focus)(open?select:trigger).focus({preventScroll:true});
  }
  function renderReservationCarChoice(reservation){
    const wrap=reservationCarChoiceRoot,formCar=$('[data-reservation-form-car]');
    if(formCar)formCar.hidden=!!reservation;
    if(!wrap)return;
    const available=['pending','approved'].includes(reservation?.status);
    wrap.hidden=!available;
    wrap.querySelector('[data-registration-car-action]')?.remove();
    if(!available){editingCarFor=null;return}
    const select=$('[data-reservation-car-select]',wrap),{cars}=getData();
    const car=cars.find(item=>item.id===reservation.carId)||reservation.carSnapshot;
    wrap.insertAdjacentHTML('afterbegin',registrationCarAction(car,{booked:true}));
    select.innerHTML='<option value="">Vyber auto</option>'+cars.map(item=>{
      const name=[item.nickname||item.model||'BMW E36',item.body,item.primary?'Hlavní':''].filter(Boolean).join(' · ');
      return `<option value="${esc(item.id)}">${esc(name)}</option>`;
    }).join('')+addCarOption;
    select.disabled=reservationCarSaving;
    $('[data-reservation-car-save]',wrap).disabled=reservationCarSaving;
    $('[data-reservation-car-cancel]',wrap).disabled=reservationCarSaving;
    setCarMenu(editingCarFor===reservation.id,{focus:false});
  }
  function openReservationPayments(){const url=new URL(location.href);url.searchParams.set('payment','sraz');history.replaceState(history.state,'',url);openSection('payments')}
  function renderReservation(){
    const data=getData(),r=data.reservation,miniStatus=$('[data-reservation-status]'),year=$('[data-res-year]'),title=$('[data-res-title]'),car=$('[data-res-car]'),mailState=$('[data-reservation-mail-state]');
    const services=$('[data-booked-services]');
    if(services){
      const rate=mealDailyRate(r?.mealItems||[],r?.crew);
      services.innerHTML=r?.eventId!=='united-2027'?'':
        (r.sleep==='Stan'&&!r.accommodationSnapshot?'<p>Místo pro stan si domluvíš a zaplatíš přímo v kempu. E36 United místa pro stany nespravuje ani negarantuje jejich dostupnost.</p>':'')
        +(r.accommodationSnapshot?.kind==='tent'?'<p>'+campCharge(r.accommodationSnapshot.peopleCount,r.accommodationSnapshot.nights)+'</p>':'')
        +(r.mealItems||[]).map(i=>`<p>${esc(i.day)} · ${esc(mealLabels[i.kind])} · ${numericValue(i.quantity)} × ${formatCzk(i.price)}</p>`).join('')
        +(rate?`<small class="meal-rate">${esc(rate)}</small>`:'')
        +(mealLabel(r)?`<button type="button" data-member-meals="${esc(r.id)}">${mealLabel(r)}</button>`:'');
      services.hidden=!services.childElementCount;
    }
    const unified=$('.reservation-unified-card');if(unified)unified.hidden=false;const workbench=$('[data-reservation-workbench]');if(workbench)workbench.dataset.registrationMode=r?'reservation':'plan';
    const submit=$('[data-reservation-submit]');
    const editable=reservationFormIsEditable(r);
    if(reservationForm){reservationForm.hidden=!r&&plannerModalMode!=='plan';reservationForm.classList.toggle('is-editing',editable);reservationForm.classList.toggle('is-view-mode',!!r&&!editable);for(const field of reservationForm.elements){if(field.closest('[data-booked-services],[data-reservation-member-actions],[data-cancel-request],[data-reservation-payment-link]'))continue;field.disabled=!editable}renderAccommodationOptionChoices(r?.accommodationSnapshot?.optionId||accommodationOptionSelect?.value||'');syncMemberSleep()}
    const buttonLabels={pending:'Uložit změny',approved:'Odeslat žádost o změnu',rejected:'Odeslat ke schválení',cancelled:'Odeslat ke schválení'},rejectedClosed=r?.status==='rejected'&&!editable;
    const planLabel=reservationState.registrationOpen?'Odeslat ke schválení':(preliminary?.status==='active'?'Uložit změny':'Uložit předběžnou registraci');
    const buttonLabel=plannerModalMode==='plan'?planLabel:rejectedClosed?'Registrace nebyla schválena':!editable?(r?.status==='approved'?'REGISTRACE JE SCHVÁLENÁ':'PŘÍJEM REGISTRACÍ JE UZAVŘENÝ'):!r&&!reservationState.registrationOpen?'Uložit předběžnou registraci':r?(buttonLabels[r.status]||'Uložit změny'):'Odeslat ke schválení';
    if(submit){submit.disabled=!editable;submit.classList.toggle('is-rejected-closed',rejectedClosed);submit.innerHTML=rejectedClosed?buttonLabel:`${buttonLabel} <span>→</span>`}
    const {event,registrationOpen}=reservationState;
    const admissionStrip=!r&&(registrationOpen||preliminaryEnabled)?memberAdmissionMarkup(event):'';
    const admissionSlot=$('[data-reservation-admission]');
    if(admissionSlot){
      admissionSlot.hidden=!admissionStrip;
      admissionSlot.innerHTML=admissionStrip;
    }
    renderActionCenter({reservation:r,registrationOpen,admissionStrip,plan:preliminary?.status==='active'?preliminary:null,planEnabled:preliminaryEnabled,plannerWaiting:isPlannerWaitingState(),plannerDraft:Boolean(draftApplicable(editorDraft)||activePlannerHandoff||legacyPlannerDraftApplied),plannerUnavailable:plannerDraftSyncState==='error',event,plannerEventYear:activePlannerHandoff?.eventYear});renderSavedReservationPrice(r);reservationPayments.renderReservationPayment(r);
    const paymentLink=$('[data-reservation-payment-link]');if(paymentLink){paymentLink.hidden=!r||r.cancellationPending;paymentLink.textContent=reservationPaymentAction(r,formatCzk)}renderReservationFormCopy(r);renderReservationRequest(r);renderReservationCarChoice(r);renderPlannerHandoff();
    if(!r){
      const open=reservationState.registrationOpen,waiting=isPlannerWaitingState(),eventYear=reservationState.event?.year||waiting&&activePlannerHandoff.eventYear||'NEXT';
      const activePlan=preliminary?.status==='active',eventName=eventDisplayName();setReservationCardStatus(activePlan?'preliminary':null);
      if(miniStatus)miniStatus.textContent=activePlan?'Předběžná registrace':waiting?'Rozpracovaná registrace':'';if(year)year.textContent=eventYear;if(title)title.textContent=activePlan?'Předběžná registrace':waiting?'Rozpracovaná registrace':`United ${eventYear}`;if(car)car.textContent=activePlan?'Nezávazná · bez zajištěné kapacity.':'';
      const stateKicker=$('.reservation-state>small'),detailKicker=$('[data-reservation-detail-kicker]'),detailTitle=$('[data-reservation-detail-title]');if(stateKicker)stateKicker.textContent=activePlan?'PŘEDBĚŽNÁ REGISTRACE':'STAV REGISTRACE';if(detailKicker)detailKicker.textContent=activePlan?'PŘEDBĚŽNÁ REGISTRACE / UNITED':'REGISTRACE / UNITED';if(detailTitle)detailTitle.textContent=activePlan?'Tvoje předběžná registrace':'Tvoje registrace';
      $('[data-reservation-state-symbol]').textContent=activePlan?'✓':open?'+':'—';$('[data-reservation-state-label]').textContent=activePlan?(open?'Předběžná registrace k potvrzení':'Předběžná registrace uložená'):(draftApplicable(editorDraft)||activePlannerHandoff)?'Registraci na United máš rozpracovanou':(open||preliminaryEnabled?'Zatím bez registrace':'Registrace jsou uzavřené');$('[data-reservation-year]').textContent=eventYear;$('[data-reservation-title]').textContent=personalTitle(eventName,eventYear);
      const windowCopy=`Registrace na ${eventName} nyní nejsou otevřené.`;
      $('[data-reservation-description]').textContent=activePlan?(open?'Registrace jsou otevřené.':'Až otevřeme registrace, dáme Ti vědět a registraci dokončíš.'):waiting?'':open?'':preliminaryEnabled?'Zatím přijímáme předběžné registrace.':windowCopy;
      if(mailState){mailState.classList.remove('is-confirmed');mailState.querySelector('span').textContent=open?'Po odeslání bude registrace čekat na schválení.':'Předběžná registrace neblokuje kapacitu.'}
      renderPreliminary();
      plannerExperience.sync();
      return;
    }
    setReservationCardStatus(r.status);
    const stateKicker=$('.reservation-state>small');if(stateKicker)stateKicker.textContent='STAV REGISTRACE';
    const detailKicker=$('[data-reservation-detail-kicker]'),detailTitle=$('[data-reservation-detail-title]');if(detailKicker)detailKicker.textContent='REGISTRACE / UNITED';if(detailTitle)detailTitle.textContent='Tvoje registrace';
    renderPreliminary();
    const statusText=reservationStatusNames[r.status]||r.status||'Čeká na schválení';
    if(reservationForm&&!approvedChangeMode)prefillApprovedReservation(r);
    if(miniStatus)miniStatus.textContent=statusText;if(year)year.textContent=r.year||'NEXT';if(title)title.textContent=r.title||'United registrace';if(car)car.textContent=r.carSnapshot?`${r.carSnapshot.nickname||r.carSnapshot.model} · ${r.carSnapshot.body}`:'Auto zatím není vybrané';
    $('[data-reservation-state-symbol]').textContent=(r.cancellationPending||r.changePending)?'◷':reservationStatusSymbols[r.status]||'·';$('[data-reservation-state-label]').textContent=r.cancellationPending?'ZRUŠENÍ ČEKÁ NA SCHVÁLENÍ':r.changePending?'ZMĚNA ČEKÁ NA SCHVÁLENÍ':reservationStatusLoudNames[r.status]||String(r.status||'AKTUÁLNÍ').toUpperCase();$('[data-reservation-year]').textContent=r.year||'NEXT';$('[data-reservation-title]').textContent=personalTitle(r.title,r.year);
    const description=$('[data-reservation-description]');
    description.textContent=reservationDescription(r);
    if(['rejected','cancelled'].includes(r.status)){
      const contact=document.createElement('a');
      contact.href='mailto:united@e36united.cz';
      contact.textContent='Kontaktuj tým United';
      contact.style.cssText='font-weight:700;text-decoration:underline;text-underline-offset:3px';
      description.append(r.payment?.amountPaidCzk>0?'K evidované platbě se nám ozvi. ':'Máš otázku? ',contact);
    }
    const sleep=r.arrival==='Jen na otočku'?'Bez ubytování':r.sleep,stay=staySummaryParts(r);
    const snapshot=r.accommodationSnapshot,camping=ownTent(sleep)&&!snapshot;
    const accommodationPrimary=camping?'Stan':snapshot?peopleText(snapshot.peopleCount):sleep==='Bez ubytování'?'Bez ubytování':peopleText(r.accommodationUnits),accommodationSecondary=camping?'Platba na místě v kempu':snapshot?`${snapshot.unitCount}× ${snapshot.optionName}`:sleep==='Bez ubytování'?'':sleep||'—';
    const summary=$('[data-reservation-summary]');summary.innerHTML=`<div class="reservation-car-tile"></div><div><small>PŘÍJEZD A POBYT</small>${summaryValue(stay.primary,stay.secondary)}</div><div><small>POSÁDKA</small>${summaryValue(peopleText(r.crew))}</div><div><small>SHOW &amp; SHINE</small>${summaryValue(r.showshine||'—')}</div><div><small>VSTUPNÉ</small>${summaryValue(r.admissionCzk==null?'Zatím neurčeno':formatCzk(r.admissionCzk))}</div><div class="member-summary-accommodation"><small>UBYTOVÁNÍ</small>${summaryValue(accommodationPrimary,accommodationSecondary)}</div>`;
    if(reservationCarChoiceRoot&&!reservationCarChoiceRoot.hidden)summary.firstElementChild.append(reservationCarChoiceRoot);
    else summary.firstElementChild.innerHTML=registrationCarAction(r.carSnapshot,{booked:true,editable:false});
    renderReservationCarPhoto(r);
    if(mailState){mailState.classList.toggle('is-confirmed',r.status==='approved');mailState.querySelector('span').textContent=reservationDescription(r)}
  }

  async function submitReservation(event){
    event.preventDefault();
    if(!getCurrentUser())return toast('Nejdřív se přihlas.');
    const data=getData();
    setReservationFormStatus();
    if(!reservationState.registrationOpen&&data.reservation?.status!=='approved'&&!preliminaryMode()){const message='Registraci si můžeš připravit. Odeslat ji půjde po otevření registrací.';setReservationFormStatus('error',message);return toast(message)}
    syncMemberSleep();const savingPlan=preliminaryMode(),car=ensureSelectedReservationCar();
    if(!savingPlan&&!car){
      // A keyboard or programmatic submit must respect the same gate as the button.
      if(data.reservation)return setReservationFormStatus('error','Zkontroluj auto v registraci.');
      plannerExperience.sync();
      const target=data.cars.length?reservationForm.elements.carId:reservationForm.querySelector('[data-member-planner-add-car]');
      target?.scrollIntoView({block:'center'});
      target?.focus({preventScroll:true});
      return;
    }
    const fd=new FormData(event.currentTarget);
    const crew=Number(fd.get('crew'));
    if(!Number.isInteger(crew)||crew<1||crew>MAX_RESERVATION_CREW){const message=`Posádka musí mít 1 až ${MAX_RESERVATION_CREW} osob.`;setReservationFormStatus('error',message);toast(message);crewInput?.focus();return}
    const arrival=fd.get('arrival')||'Pátek',sleep=arrival==='Jen na otočku'?'Bez ubytování':fd.get('sleep');
    const stay=formStay();
    if(!stay){const message='Upřesni příjezd a odjezd.';setReservationFormStatus('error',message);return toast(message)}
    const {attendanceType,departure}=stay;
    const wantsAccommodation=attendanceType!=='day_visit'&&sleep!=='Bez ubytování'&&!ownTent(sleep),accommodationOption=wantsAccommodation?selectedAccommodationOption():null;
    const accommodationUnits=wantsAccommodation?crew:0;
    if(wantsAccommodation&&(!accommodationOption||!accommodationOption.active)){const message=accommodationOption&&!accommodationOption.active?'Dříve vybraná varianta už není dostupná. Vyber aktuální možnost ubytování.':'Vyber konkrétní typ ubytování.';setReservationFormStatus('error',message);toast(message);accommodationOptionSelect?.focus();return}
    if(!preliminaryMode()&&!approvedChangeMode&&accommodationOption?.inventoryMode==='limited'&&numericValue(accommodationOption.freeUnits)<accommodationUnitCount(accommodationUnits,accommodationOption)){const message=`${accommodationOption.name} už nemá dost volné kapacity pro tvoji posádku. Vyber jinou možnost.`;setReservationFormStatus('error',message);toast(message);accommodationOptionSelect?.focus();return}
    const button=$('[data-reservation-submit]');setButtonBusy(button,true,savingPlan?'Ukládám předběžnou registraci…':'Odesílám registraci…');
    let completedMessage='';
    try{
      await flushEditorDraft();
      const admission=quotedAdmission();
      const requestBody={eventId:reservationState.event.id,departure,quotedTotalCzk:admission==null?null:Number(admission)+Number(data.reservation?.status==='approved'?data.reservation.mealTotalCzk:0)+(accommodationOption?priceAccommodation(accommodationOption,accommodationUnits).totalCzk:0),reservationId:data.reservation?.id||null,carId:car?.id||null,arrival,crew,attendanceType,accommodation:sleep,accommodationOptionId:accommodationOption?.id||null,accommodationUnits,showShine:fd.get('showshine'),note:fd.get('note'),...(activePlannerHandoff&&plannerHandoffApplied?{plannerDraftId:activePlannerHandoff.draftId}:{})};
      if(savingPlan){
        const user=getCurrentUser();
        const payload=await apiRequest('/api/preliminary-reservations/current',{method:'PUT',body:{eventId:reservationState.event.id,revision:preliminary?.revision||0,carId:car?.id||null,arrival,departure,attendanceType,crew,
          crewDetails:String(fd.get('preliminaryCrewDetails')||'').split('\n').map(value=>value.trim()).filter(Boolean),accommodation:sleep,accommodationOptionId:accommodationOption?.id||null,accommodationUnits,showShine:fd.get('showshine'),note:fd.get('note')}});
        if(getCurrentUser()!==user)return;preliminary=payload.preliminary;preliminaryApplied=true;await clearPlannerDraftAfterPlanSave();closeChangePlanner({force:true,render:false});completedMessage='Předběžná registrace byla uložena.';toast(completedMessage);return;
      }
      if(!data.reservation&&preliminary?.status==='active'){requestBody.preliminaryId=preliminary.id;requestBody.preliminaryRevision=preliminary.revision;}
      if(data.reservation?.status==='approved'){
        const proposed={reservationId:requestBody.reservationId,type:'change',memberNote:'',arrival,departure,quotedTotalCzk:requestBody.quotedTotalCzk,crew:requestBody.crew,accommodation:requestBody.accommodation,accommodationOptionId:requestBody.accommodationOptionId,accommodationUnits:requestBody.accommodationUnits,showShine:requestBody.showShine,note:requestBody.note};
        const payload=await apiRequest('/api/reservations/current/requests',{method:'POST',body:proposed});const reservation=normalizeReservation({...data.reservation,request:payload.request});setReservation(reservation);await clearEditorDraft();closeChangePlanner({force:true,render:false});completedMessage='Žádost o změnu byla odeslána ke schválení';toast(completedMessage);return;
      }
      const payload=await apiRequest('/api/reservations/current',{method:'PUT',body:requestBody});
      const reservation=normalizeReservation(payload?.reservation);if(!reservation)throw new Error('reservation_response_invalid');
      reservationState={registrationOpen:payload?.registrationOpen===true,event:payload?.event||reservationState.event,message:payload?.message||'',accommodationOptions:Array.isArray(payload?.accommodationOptions)?payload.accommodationOptions.map(normalizeAccommodationOption).filter(option=>option.id):reservationState.accommodationOptions};
      setReservation(reservation);await clearEditorDraft();if(activePlannerHandoff&&plannerHandoffApplied)clearPlannerHandoff();if(legacyPlannerDraftApplied)clearLegacyPlannerDraft();if(plannerModalMode==='plan')closeChangePlanner({force:true,render:false});onReservationSaved();completedMessage='Registrace byla uložena.';toast(completedMessage);
    }catch(error){const message=formatApiError(error);console.error('Reservation save failed',error);setReservationFormStatus('error',message);toast(message)}
    finally{setButtonBusy(button,false);plannerExperience.sync();if(completedMessage){renderReservation();setReservationFormStatus('success',completedMessage)}if(completedMessage&&activePlannerHandoff&&plannerHandoffApplied&&!preliminaryMode())applyPlannerHandoffToForm()}
  }
  async function submitCancellation(){
    const data=getData(),button=$('[data-request-cancel-submit]');if(!data.reservation||button?.disabled)return;setButtonBusy(button,true,'Odesílám…');
    setReservationFormStatus();try{const payload=await apiRequest('/api/reservations/current/requests',{method:'POST',body:{reservationId:data.reservation.id,type:'cancellation',memberNote:$('[data-cancel-request-note]')?.value||''}});setReservation(normalizeReservation({...data.reservation,request:payload.request}));renderReservation();const message=payload.message||'Žádost o zrušení byla odeslána.';setReservationFormStatus('success',message);toast(message)}
    catch(error){const message=formatApiError(error);console.error('Cancellation request failed',error);setReservationFormStatus('error',message);toast(message)}finally{setButtonBusy(button,false)}
  }
  async function saveReservationCar(){
    const data=getData(),select=reservationCarChoiceRoot?.querySelector('[data-reservation-car-select]'),button=reservationCarChoiceRoot?.querySelector('[data-reservation-car-save]'),car=data.cars.find(item=>String(item.id)===String(select?.value));if(!data.reservation||reservationCarSaving)return;
    const error=reservationCarChoiceRoot.querySelector('[data-reservation-car-choice-error]');
    if(!car){select?.setAttribute('aria-invalid','true');if(error){error.textContent='Vyber skutečné auto z garáže.';error.hidden=false}select?.focus();return}
    select.removeAttribute('aria-invalid');if(error)error.hidden=true;reservationCarSaving=true;select.disabled=true;
    const cancel=$('[data-reservation-car-cancel]',reservationCarChoiceRoot);cancel.disabled=true;
    const actor=getCurrentUser()?.uid,reservationId=data.reservation.id,generation=++reservationCarGeneration;
    const isCurrent=()=>generation===reservationCarGeneration&&actor===getCurrentUser()?.uid&&getData().reservation?.id===reservationId;
    setButtonBusy(button,true,'Ukládám…');try{await apiRequest(`/api/reservations/${encodeURIComponent(reservationId)}/car`,{method:'PATCH',body:{carId:car.id}});if(!isCurrent())return;setReservation(normalizeReservation({...data.reservation,carId:car.id,carSnapshot:car}));editingCarFor=null;renderReservation();$('[data-registration-car-action]',reservationCarChoiceRoot)?.focus({preventScroll:true});toast('Auto registrace bylo změněno.')}
    catch(error){if(!isCurrent())return;console.error('Reservation car update failed',error);toast(formatApiError(error))}finally{if(generation===reservationCarGeneration){reservationCarSaving=false;select.disabled=false;cancel.disabled=false;setButtonBusy(button,false)}}
  }

  async function applyPlannerDraft(serverResult={available:false,draft:null},{isCurrent=()=>true}={}){
    if(!reservationForm||!getCurrentUser())return;
    const data=getData();let localEditor=null;try{localEditor=validatePlannerHandoff(JSON.parse(localStorage.getItem(editorKey())||'null'))}catch{}
    const serverEditor=serverResult.draft?.editor?validatePlannerHandoff(serverResult.draft):null;
    const candidate=newerPlannerDraft(draftApplicable(localEditor)?localEditor:null,draftApplicable(serverEditor)?serverEditor:null);
    if(candidate){restoreEditorDraft(candidate);if(candidate===localEditor&&(!serverEditor||candidate.createdAt>serverEditor.createdAt)){draftPending=candidate;void flushEditorDraft()}renderReservation();return candidate}
    const serverDraft=serverResult.draft;
    const localHandoff=loadPlannerHandoff(),serverHandoff=!serverDraft?.editor&&plannerEventMatches(serverDraft)?validatePlannerHandoff(serverDraft):null;
    let handoff=newerPlannerDraft(localHandoff,serverHandoff);
    plannerDraftSyncState=serverResult.available?'ready':'error';
    if(localHandoff&&handoff===localHandoff){
      const editorBefore=editorDraft,formBefore=changePlannerFingerprint();
      const promotionCurrent=()=>isCurrent()&&editorDraft===editorBefore&&changePlannerFingerprint()===formBefore;
      try{localStorage.setItem(`e36UnitedPlannerHandoffOwner:v1:${localHandoff.draftId}`,getCurrentUser().uid)}catch{}
      try{
        const payload=await apiRequest('/api/planner-draft',{method:'PUT',body:{draft:localHandoff}});
        if(!promotionCurrent())return;
        handoff=validatePlannerHandoff(payload?.draft)||localHandoff;plannerDraftSyncState='ready';
      }catch(error){if(!promotionCurrent())return;if(isAuthorizationFailure(error))throw error;console.warn('Planner handoff promotion failed; local fallback retained.',error);plannerDraftSyncState='error';handoff=localHandoff}
    }
      if(handoff){
      void apiRequest('/api/planner-handoffs/claim',{method:'POST',body:{draft:handoff}}).catch(error=>console.warn('Planner tracking unavailable',error));
      activePlannerHandoff=handoff;plannerHandoffApplied=false;plannerHandoffChoice=data.reservation||preliminary?.status==='active'?'kept':'applied';
      if(preliminary?.status==='active'&&!data.reservation){applyPreliminary();renderReservation();toast('Předběžnou registraci jsme nepřepsali. Vyber, zda ji chceš otevřít, nebo načíst nový výběr.')}
      else if(!data.reservation)applyPlannerHandoffToForm({navigate:false});else{renderPlannerHandoff();toast('Pro tento ročník už máš registraci. Výběr z Weekend Planneru ji nepřepsal.')}
      return handoff;
    }
    if(preliminary?.status==='active'&&!data.reservation){applyPreliminary();renderPreliminary();return}
    if(plannerDraftSyncState==='error'){renderReservation();toast('Předběžnou registraci teď nelze ověřit. Přihlášení i lokální draft zůstaly beze změny.');return}
    let raw=null;try{raw=localStorage.getItem(plannerDraftKey)||localStorage.getItem('e36UnitedReservationDraftV20')}catch(error){console.debug('Starší výběr z Weekend Planneru není dostupný.',error)}
    if(!raw)return;
    try{
      const draft=JSON.parse(raw);if(!draft)return;
      // Old unscoped browser preferences cannot safely be assigned to an account.
      if(draft.accountId!==getCurrentUser()?.uid||draft.eventId!==reservationState.event?.id)return;
      if(data.reservation){
        toast('Už máš registraci. Starší výběr z Weekend Planneru ji nepřepsal.');
        return;
      }
      reservationForm.elements.departure.value=resolveStay(draft)?.departure||'';
    if(reservationForm.elements.arrival)reservationForm.elements.arrival.value=draft.arrival||'Pátek';
      if(reservationForm.elements.crew)reservationForm.elements.crew.value=draft.people||2;
      if(reservationForm.elements.sleep)reservationForm.elements.sleep.value=draft.arrival==='Jen na otočku'?'Bez ubytování':(draft.sleep||'Chatka');
      renderAccommodationOptionChoices(draft.accommodationOptionId||'');
      const showMap={'Chci soutěžit':'Ano','Jedu se podívat':'Ne','Možná':'Možná'};
      if(reservationForm.elements.showshine)reservationForm.elements.showshine.value=showMap[draft.showshine]||draft.showshine||'Ne';
      const selectedCar=setPlannerCar();
      syncMemberSleep();
      legacyPlannerDraftApplied=true;
      toast(selectedCar?'Výběr z Weekend Planneru je připravený. Zkontroluj ho a registraci odešli.':'Výběr z Weekend Planneru je připravený. Přidej auto a registraci odešli.');
    }catch(error){console.warn(error)}
  }

  function handleGarageCarSaved({carId,resumeReservation,resumePlanner}){
    renderCarSelect();renderReservation();
    if(!resumeReservation)return;
    if(!getData().reservation)setPlannerCar(carId);
    if(!getData().reservation||approvedChangeMode){plannerExperience.sync();rememberEditorDraft();renderPreliminarySummary();}
    if(resumePlanner&&!plannerModalMode)openPlanPlanner($('[data-registration-car-action]')||planOpen);
    else if(!plannerModalMode)openSection('reservation');
    toast(reservationState.registrationOpen?'Auto je uložené. Dokonči registraci.':'Auto je uložené. Dokonči předběžnou registraci.');
  }

  // The team may have made a decision in another tab. Never rehydrate an open editor.
  let checkingDecision=false;
  async function checkDecision(){
    const before=getData().reservation,user=getCurrentUser();
    const untouched=()=>user&&getCurrentUser()===user&&before===getData().reservation&&
      !plannerModalMode&&!reservationCarSaving&&!editingCarFor&&!draftApplicable(editorDraft)&&
      !document.querySelector('dialog[open], [data-cancel-request]:not([hidden]), [data-reservation-form] [aria-busy=true]');
    if(checkingDecision||document.hidden||!before?.id||!untouched()||
      !(before.status==='pending'||before.changePending||before.cancellationPending))return;
    checkingDecision=true;
    try{
      const payload=await apiRequest('/api/reservations/current?reservation='+encodeURIComponent(before.id));
      const next=normalizeReservation(payload?.reservation);
      if(!untouched()||next?.id!==before.id||next.eventId!==before.eventId)return;
      if(next.status===before.status&&next.request?.id===before.request?.id&&next.request?.status===before.request?.status&&
        next.changePending===before.changePending&&next.cancellationPending===before.cancellationPending)return;
      reservationState={...reservationState,registrationOpen:payload.registrationOpen===true,
        accommodationOptions:Array.isArray(payload.accommodationOptions)?payload.accommodationOptions.map(normalizeAccommodationOption):reservationState.accommodationOptions};
      setReservation(next);
      setReservationFormStatus();
      renderReservation();
      onReservationSaved();
    }catch(error){
      if(untouched())toast('Stav rezervace se nepodařilo obnovit. Zkus to znovu.');
    }finally{checkingDecision=false}
  }

  function bind(){
    if(bound)return;bound=true;
    $('[data-preliminary-cancel]')?.addEventListener('click',cancelPreliminary);
    planOpen?.addEventListener('click',event=>openPlanPlanner(event.currentTarget));
    arrivalSelect?.addEventListener('change',()=>syncMemberSleep('arrival'));
    crewInput?.addEventListener('input',()=>syncMemberSleep('crew'));crewInput?.addEventListener('change',()=>syncMemberSleep('crew'));
    sleepSelect?.addEventListener('change',()=>{const current=currentApprovedAccommodationOption();if(approvedChangeMode&&current&&memberAccommodationKind()!==current.kind)approvedCurrentOptionReleased=true;syncMemberSleep('accommodation')});
    accommodationOptionSelect?.addEventListener('change',()=>{const current=currentApprovedAccommodationOption();if(approvedChangeMode&&current&&accommodationOptionSelect.value!==current.id){approvedCurrentOptionReleased=true;renderAccommodationOptionChoices(accommodationOptionSelect.value)}syncMemberSleep('option')});
    syncMemberSleep();
    const selectCar=(select,context)=>{if(select.value==='__add_car__'){select.value=select.dataset.previousCar||'';window.dispatchEvent(new CustomEvent('member:add-car',{detail:{select,context}}));return}select.dataset.previousCar=select.value;if(context==='reservation'){select.removeAttribute('aria-invalid');const error=reservationCarChoiceRoot?.querySelector('[data-reservation-car-choice-error]');if(error)error.hidden=true;const button=reservationCarChoiceRoot?.querySelector('[data-reservation-car-save]');if(button&&!reservationCarSaving)button.disabled=false}if(context==='planner')plannerExperience.sync()};
    reservationForm?.elements?.carId?.addEventListener('change',event=>selectCar(event.currentTarget,'planner'));
    reservationCarChoiceRoot?.querySelector('[data-reservation-car-select]')?.addEventListener('change',event=>selectCar(event.currentTarget,'reservation'));
    $('[data-planner-handoff-use]')?.addEventListener('click',event=>{if(preliminary?.status==='active'&&!getData().reservation){openPlanPlanner(event.currentTarget,{useHandoff:true});toast('Nový výběr je načtený. Předběžná registrace se změní až po výslovném uložení.');return}applyPlannerHandoffToForm();if(!getData().reservation)openPlanPlanner(event.currentTarget);toast('Nový výběr je připravený ve Weekend Planneru. Zkontroluj ho a výslovně odešli.')});
    $('[data-planner-handoff-keep]')?.addEventListener('click',event=>{plannerHandoffChoice='kept';plannerHandoffApplied=false;if(preliminary?.status==='active'&&!getData().reservation){openPlanPlanner(event.currentTarget);return}renderReservation();renderPlannerHandoff();toast('Současná registrace zůstala beze změny.')});
    $('[data-planner-handoff-overview]')?.addEventListener('click',()=>openSection('overview'));
    $('[data-planner-handoff-continue]')?.addEventListener('click',event=>{if(getData().reservation){approvedChangeMode=false;openSection('reservation');renderReservation();return}openPlanPlanner(event.currentTarget)});
    $('[data-request-change]')?.addEventListener('click',event=>openChangePlanner(event.currentTarget));
    $('[data-car-later]')?.addEventListener('click',async event=>{
      if(plannerModalMode!=='plan'||getData().reservation||getData().cars.length)return;
      const button=event.currentTarget,draft=rememberEditorDraft();
      if(!draft)return setReservationFormStatus('error','Zkontroluj prosím termín a údaje v plánu.');
      button.disabled=true;
      const saved=await flushEditorDraft();
      button.disabled=false;
      if(editorDraft!==draft||plannerModalMode!=='plan'||getCurrentUser()?.uid!==draft.editor.accountId)return;
      if(saved!==draft&&!draftStoredLocally)return setReservationFormStatus('error','Plán se nepodařilo uložit. Zkus to znovu.');
      closeChangePlanner({force:true});
      toast((saved===draft?'Plán uložen.':'Plán uložen jen v tomto prohlížeči.')+' Registrace zatím neodešla.');
    });
    $('[data-member-planner-close]')?.addEventListener('click',()=>closeChangePlanner());
    $('[data-request-cancel-open]')?.addEventListener('click',()=>{const panel=$('[data-cancel-request]');if(panel){panel.hidden=false;$('[data-cancel-request-note]')?.focus()}});
    $('[data-request-cancel-close]')?.addEventListener('click',()=>{const panel=$('[data-cancel-request]');if(panel)panel.hidden=true});
    $('[data-request-cancel-submit]')?.addEventListener('click',submitCancellation);
    document.addEventListener('click',event=>{if(event.target.closest('[data-reservation-request-acknowledge]'))void acknowledgeChangeDecision()});
    document.addEventListener('click',event=>{const trigger=event.target.closest('[data-reservation-form-jump]');if(trigger&&!getData().reservation&&(reservationState.registrationOpen||preliminaryEnabled))requestAnimationFrame(()=>openPlanPlanner(trigger))});
    document.addEventListener('click',event=>{
      const trigger=event.target.closest('[data-registration-car-action]');if(!trigger)return;
      if(trigger.classList.contains('is-empty')){$('[data-member-planner-add-car]')?.click();return}
      if(getData().reservation){if(!trigger.disabled)setCarMenu(true);return}
      openPlanPlanner(trigger);requestAnimationFrame(()=>reservationForm?.elements?.carId?.focus());
    });
    $('[data-reservation-car-save]')?.addEventListener('click',saveReservationCar);
    $('[data-reservation-car-cancel]')?.addEventListener('click',()=>setCarMenu(false));
    reservationCarChoiceRoot?.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&editingCarFor!==null&&!reservationCarSaving){event.preventDefault();setCarMenu(false)}
    });
    changeModal?.querySelectorAll('[data-reservation-change-close]').forEach(element=>element.addEventListener('click',()=>closeChangePlanner()));
    changeModal?.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();closeChangePlanner();return}trapChangePlannerFocus(event)});
    reservationForm?.addEventListener('input',renderChangePlannerRecap);
    reservationForm?.addEventListener('change',renderChangePlannerRecap);
    reservationForm?.addEventListener('input',rememberEditorDraft);
    reservationForm?.addEventListener('change',rememberEditorDraft);
    window.addEventListener('pagehide',()=>void flushEditorDraft());
    document.addEventListener('visibilitychange',checkDecision);
    window.addEventListener('pageshow',event=>{if(event.persisted)void checkDecision()});
    window.addEventListener('member:sectionchange',event=>{
      if(event.detail.previousSection&&['overview','reservation','payments'].includes(event.detail.section))void checkDecision();
    });
    reservationForm?.addEventListener('submit',submitReservation);
  }

  return {hasActiveHandoff:()=>Boolean(activePlannerHandoff),applyPlannerDraft,bind,handleGarageCarSaved,hydratePlannerHandoffFromUrl,loadCurrentReservation,loadServerPlannerDraft,renderCarSelect,renderReservation,renderReservationCarPhoto,requestClose:options=>closeChangePlanner(options),reset};
}
