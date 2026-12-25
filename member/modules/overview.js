import {nextEventPresentation} from '../../public-event-presentation.js?v=20261213-date';
import {navigationIcon} from '../../navigation-icons.js?v=20261030-history1';
import { reservationStatusPresentation } from '../reservation-status.js?v=20261031-pixel1';
import { deriveOverviewState, selectPrimaryCar } from '../../member-portal-state.js?v=20261221-united1';
import { $, esc } from '../ui.js?v=20260924-merch2';

export function createMemberOverview({
  getData,
  onAddCar,
  getMemberSince,
  getVerified,
  getPoints,
  formatAmount,
  renderAchievementIcon,
  getMemberIdentity,
  openSection,
}) {
  let onboardingContext={reservation:null,registrationOpen:false};
  let onboardingModalIdentity='';
  let onboardingModalRestoreFocus=null;
  let onboardingBound=false;
  function overviewRow(id,title,value,action){
    return `<div>
      <i aria-hidden="true">${navigationIcon(id)}</i>
      <small>${title}</small>
      <strong data-overview-value="${id}">${esc(value)}</strong>
      <button type="button" data-overview-open="${id}">
        <svg class="overview-check" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4.5 4.5L19 7"/></svg>
        <span>${action}&nbsp;→</span>
      </button>
    </div>`;
  }

  // Account, garage and Club updates can arrive after the reservation. Keep button focus.
  function refreshOverviewRows(){
    const rows=$('.portal-overview-rows');
    if(!rows)return;
    const {cars,profile,club,reservation}=getData();
    const car=cars.find(item=>item.id===reservation?.carId)||selectPrimaryCar(cars);
    const carLabel=car&&[car.nickname,car.model,car.body].filter(Boolean).join(' · ');
    const profileReady=club?.profileCompletion?.requiredFields??Boolean(profile?.name&&profile.email&&profile.memberCode);
    const reviewed=Boolean(club?.historyCompletedAt||club?.profileCompletion?.historyReviewed);
    const approved=reservation?.status==='approved'&&!reservation.changePending&&!reservation.cancellationPending;
    const states={
      garage:cars.length>0&&'Auto je v garáži.',
      reservation:approved&&'Rezervace je schválená.',
      account:profileReady&&profile?.emailVerified&&'Údaje jsou vyplněné a e-mail je ověřený.',
      club:reviewed&&'Minulé ročníky máš projité.',
    };
    for(const [id,description] of Object.entries(states)){
      const button=$(`[data-overview-open="${id}"]`,rows);
      button.classList.toggle('is-complete',Boolean(description));
      if(description)button.setAttribute('aria-description',description);
      else button.removeAttribute('aria-description');
    }
    const garage=$('[data-overview-open="garage"]',rows);
    garage.toggleAttribute('data-overview-add-car',!cars.length);
    $('span',garage).textContent=(cars.length?'Otevřít Garáž':'Přidat auto')+'\u00a0→';
    $('[data-overview-value="garage"]',rows).textContent=carLabel||'Zatím nemáš přidané auto';
    $('[data-overview-value="account"]',rows).textContent=profile?.name||'Doplň osobní údaje';
    $('[data-overview-value="club"]',rows).textContent=states.club||'Ověřené účasti, body a ocenění';
  }

  function renderMemberCard(){
    refreshOverviewRows();
    const data=getData(),p=data.profile||{},nickname=p.nickname||p.name?.split(' ')[0]||'Driver';
    const nameEl=$('[data-card-name]');if(nameEl)nameEl.textContent=(p.name||'United Member').toUpperCase();const summaryName=$('[data-summary-name]');if(summaryName)summaryName.textContent=p.name||'United Member';
    const code=p.memberCode?String(p.memberCode).replace(/^EU-?/i,'').slice(-6):String((p.email||nickname).split('').reduce((total,character)=>total+character.charCodeAt(0),0)%900+100);
    const idEl=$('[data-card-id]');if(idEl)idEl.textContent=code;
    const summaryCode=$('[data-summary-member-code]');if(summaryCode)summaryCode.textContent=p.memberCode||`EU${code}`;
    const car=selectPrimaryCar(data.cars);const carEl=$('[data-card-car]');if(carEl)carEl.textContent=car?`${car.body} · ${car.model}${car.nickname?' · '+car.nickname:''}`:'BMW E36 · Garáž čeká na první auto';
    const sinceEl=$('[data-member-since]'),attendanceEl=$('[data-attendance-count]');if(sinceEl)sinceEl.textContent=getMemberSince()||'—';if(attendanceEl)attendanceEl.textContent=getVerified();
  }

  function renderPoints(){
    const data=getData(),points=getPoints(),threshold=Number(data.club?.rewardThreshold||12),overview=$('[data-overview-points]'),overviewFill=$('[data-overview-points-fill]');
    if(overview)overview.textContent=points;
    if(overviewFill)overviewFill.style.width=`${Math.min(100,points/threshold*100)}%`;
  }

  function achievementTierClass(achievement={}){
    const tier=String(achievement.tier||'').toLowerCase(),isTop3=achievement.type==='show-shine'&&String(achievement.id||'').startsWith('sns-top3-'),isPhotoTier=achievement.type==='community'&&achievement.name==='BMW PROSPEKT';
    return (isTop3||isPhotoTier)&&['bronze','silver','gold'].includes(tier)?`is-tier-${tier}`:'';
  }

  function renderFeaturedAchievements(){
    const featuredItems=(getData().club?.featuredAchievements||[]).slice(0,4),featured=$('[data-featured-achievements]');
    if(featured)featured.innerHTML=featuredItems.length?featuredItems.map(achievement=>{const tierClass=achievementTierClass(achievement);return `<button aria-expanded="false" class="featured-achievement ${tierClass}" data-achievement-id="${esc(achievement.id)}" type="button"><i>${renderAchievementIcon(achievement)}</i><span><b>${esc(achievement.name)}</b>${tierClass?`<small class="featured-achievement-tier">${esc(achievement.tier)}</small>`:''}</span></button>`}).join(''):'<span class="featured-achievement-empty">První Achievement čeká na odemčení.</span>';
  }

  function renderActionCenter({reservation,registrationOpen,admissionStrip='',plan,planEnabled,plannerWaiting,plannerDraft,plannerUnavailable,event,plannerEventYear}){
    const eventYear=reservation?.year&&reservation.year!=='NEXT'?reservation.year:(event?.year||plannerWaiting&&plannerEventYear||new Date().getFullYear());
    const card=$('[data-reservation-overview-card]'),empty=$('[data-action-center-empty]'),emptyCopy=$('[data-action-center-empty-copy]'),eventElement=$('[data-reservation-overview-event]'),label=$('[data-reservation-overview-label]'),copy=$('[data-reservation-overview-copy]'),action=$('[data-reservation-overview-action]');
    const view=deriveOverviewState({reservation,registrationOpen,plan,planEnabled,plannerWaiting,plannerDraft,plannerUnavailable,eventYear:event?eventYear:null,eventName:event?.title||'',formatAmount});if(card){card.hidden=!view.active;card.dataset.jump=view.target||'reservation';card.toggleAttribute('data-reservation-form-jump',view.openEditor===true)}if(empty)empty.hidden=view.active;if(emptyCopy)emptyCopy.textContent=view.emptyCopy;
    if(eventElement)eventElement.textContent=event?.title||`UNITED ${eventYear}`;
    const status=reservationStatusPresentation(reservation,{plan:plan?.status==='active',draft:plannerWaiting||plannerDraft,open:registrationOpen||planEnabled,error:plannerUnavailable});if(card)card.dataset.tone=status.tone;const symbol=$('[data-overview-state-symbol]');if(symbol)symbol.textContent=status.symbol;
    if(label)label.textContent=view.label;if(copy){copy.textContent=view.copy;copy.classList.toggle('is-payment-summary',view.target==='payments');copy.dataset.tone=status.paymentTone||'neutral'}if(action)action.hidden=!view.action;if(action)action.innerHTML=view.action?`${view.action} <b>→</b>`:'';
    const summary=$('[data-portal-overview-summary]');
    if(summary){
      const stay=reservation?`${reservation.arrival} · ${reservation.crew} ${reservation.crew===1?'osoba':reservation.crew>=2&&reservation.crew<=4?'osoby':'osob'} · ${reservation.sleep}`:plan?.preferences?`${plan.preferences.arrival} · ${plan.preferences.accommodation}`:plannerDraft?'Rozpracovaný plán najdeš v rezervaci.':'Zatím nemáš odeslanou rezervaci.';
      const admission=admissionStrip?`<div data-overview-admission>${admissionStrip}</div>`:'';
      summary.innerHTML=`${admission}<div class="portal-overview-rows">
        ${overviewRow('garage','Jakým autem přijedeš?','','Přidat auto')}
        ${overviewRow('reservation','Účast na srazu a ubytování',stay,'Otevřít rezervaci')}
        ${overviewRow('account','Profil','','Upravit profil')}
        ${overviewRow('club','United Club','','Můj Club')}
      </div>`;
      refreshOverviewRows();
      summary.querySelectorAll('[data-overview-open]').forEach(button=>button.addEventListener('click',()=>{if(button.hasAttribute('data-overview-add-car'))onAddCar?.();else openSection(button.dataset.overviewOpen)}));
    }
    onboardingContext={reservation,registrationOpen,plan,planEnabled,event,draft:plannerDraft||plannerWaiting||plan?.status==='active'};renderOnboarding();
  }

  function setStep(button, state, complete, disabled=false){
    if(!button)return;
    button.classList.toggle('is-complete',complete);if(button.tagName==='BUTTON')button.disabled=disabled;
    const copy=button.querySelector('em');if(copy)copy.textContent=state;
  }
  function onboardingState(){
    const data=getData(),{reservation,registrationOpen,plan}=onboardingContext;
    const profileReady=data.club?.profileCompletion?.requiredFields!==false&&!!data.profile?.name;
    const hasCar=Array.isArray(data.cars)&&data.cars.length>0;
    return {...onboardingContext,data,profileReady,hasCar,complete:profileReady&&hasCar&&(!registrationOpen||!!reservation)};
  }
  function renderOnboardingCard(root,state){
    if(!root)return;
    const {data,reservation,registrationOpen,plan,profileReady,complete}=state;
    root.classList.toggle('is-complete',complete);root.hidden=complete;
    const kicker=root.querySelector('header span'),title=root.querySelector('header h2');
    if(kicker)kicker.textContent=complete?'Děkujeme, že jsi UNITED':'TVŮJ UNITED ZAČÍNÁ TADY';
    const {planEnabled,event,draft}=state;
    const call=registrationOpen&&!reservation;
    if(title)title.innerHTML=call&&profileReady?'Účet máš.<br><em>Teď se přidej na sraz!</em>':'Můj United<br><em>Tvůj přehled</em>';
    setStep(root.querySelector('[data-onboarding-profile]'),profileReady?'Účet je založený ✓':'Doplň údaje v účtu.',profileReady);
    const step=root.querySelector('[data-onboarding-reservation]');
    const year=event?.year||reservation?.eventYear||'';
    step.querySelector('strong').textContent=('United '+year).trim();
    const date=step.querySelector('[data-onboarding-date]');
    const when=nextEventPresentation(event,undefined,'long')?.dateLabel||'';
    const place=event?.venueName||(event?.id==='united-2027'?'Zbraslavice':'');
    date.textContent=[when,place].filter(Boolean).join(' · ');
    date.hidden=!date.textContent;
    const action=reservation?'Otevřít registraci':call?(draft?'Dokončit registraci na sraz':'Registrovat se na sraz'):
      planEnabled?(plan?.status==='active'?'Otevřít předběžnou registraci':'Připravit plán'):'Registrace je uzavřená';
    const closed=!registrationOpen&&!planEnabled&&!reservation;
    step.toggleAttribute('data-reservation-form-jump',!reservation&&!closed);
    setStep(step,action+(closed?'':' →'),!!reservation,closed);
    const states=new Map([
      ['garage',data.cars.length>0],
      ['club',(data.club?.history||[]).some(item=>item.attendance?.status==='approved')],
      ['photos',Number(data.club?.approvedPhotoCount||0)>0],
    ]);
    root.querySelectorAll('.united-onboarding-club [data-jump]').forEach(button=>button.classList.toggle('is-complete',states.get(button.dataset.jump)===true));
  }
  function onboardingStorageKey(identity){return `e36UnitedOnboardingIntroV1:${identity}`}
  function introWasSeen(identity){try{return localStorage.getItem(onboardingStorageKey(identity))==='closed'}catch{return false}}
  function markIntroSeen(identity){if(!identity)return;try{localStorage.setItem(onboardingStorageKey(identity),'closed')}catch{}}
  function closeOnboardingIntro({remember=true}={}){
    const modal=$('[data-onboarding-intro-modal]');if(!modal||modal.hidden)return;
    if(remember)markIntroSeen(onboardingModalIdentity);modal.hidden=true;document.body.classList.remove('onboarding-intro-open');
    if(onboardingModalRestoreFocus?.isConnected)onboardingModalRestoreFocus.focus();onboardingModalRestoreFocus=null;onboardingModalIdentity='';
  }
  function showOnboardingIntro(state){
    const identity=String(getMemberIdentity?.()||'');const modal=$('[data-onboarding-intro-modal]'),content=$('[data-onboarding-intro-content]');
    if(!identity||state.complete||introWasSeen(identity)||!modal||!content||!modal.hidden)return;
    const card=$('[data-united-onboarding]').cloneNode(true);card.removeAttribute('data-united-onboarding');card.dataset.onboardingIntroCard='';
    onboardingModalIdentity=identity;onboardingModalRestoreFocus=document.activeElement;content.replaceChildren(card);
    modal.hidden=false;document.body.classList.add('onboarding-intro-open');modal.querySelector('[data-onboarding-intro-close]')?.focus();
  }
  function bindOnboarding(){
    if(onboardingBound)return;onboardingBound=true;const modal=$('[data-onboarding-intro-modal]');
    const fitViewport=()=>{const viewport=window.visualViewport;if(!modal)return;modal.style.setProperty('--intro-height',`${viewport?.height||innerHeight}px`);modal.style.setProperty('--intro-top',`${viewport?.offsetTop||0}px`)};
    fitViewport();window.visualViewport?.addEventListener('resize',fitViewport);window.visualViewport?.addEventListener('scroll',fitViewport);window.addEventListener('resize',fitViewport);
    modal?.addEventListener('click',event=>{const jump=event.target.closest('[data-jump]');if(jump){closeOnboardingIntro();openSection?.(jump.dataset.jump);return}if(event.target.closest('[data-onboarding-intro-close]'))closeOnboardingIntro()});
    document.addEventListener('keydown',event=>{if(!modal||modal.hidden)return;if(event.key==='Escape'){event.preventDefault();closeOnboardingIntro();return}if(event.key!=='Tab')return;const focusable=[...modal.querySelectorAll('button:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')].filter(item=>item.getClientRects().length);if(!focusable.length)return;const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}});
  }
  function renderOnboarding(){
    bindOnboarding();const state=onboardingState(),root=$('[data-united-onboarding]'),completeBadge=$('[data-profile-complete]');renderOnboardingCard(root,state);if(completeBadge)completeBadge.hidden=!state.complete;
    const modal=$('[data-onboarding-intro-modal]'),content=$('[data-onboarding-intro-content]');if(modal&&!modal.hidden&&content){const card=root.cloneNode(true);card.removeAttribute('data-united-onboarding');card.dataset.onboardingIntroCard='';content.replaceChildren(card);if(state.complete)closeOnboardingIntro()}
    queueMicrotask(()=>showOnboardingIntro(state));
  }

  return {refreshOnboarding:renderOnboarding,refreshOverviewRows,renderActionCenter,renderFeaturedAchievements,renderMemberCard,renderPoints,resetOnboarding:()=>closeOnboardingIntro({remember:false})};
}
