import {resendVerification,verificationWait} from '../registration-verification.js?v=20261222-action1';
import { $, setButtonBusy, toast } from '../ui.js?v=20260924-merch2';
import {memberQrMarkup} from '../../member-qr-renderer.js?v=20260923-live6';

export function createMemberAccount({
  getFirebase,
  apiRequest,
  getCurrentUser,
  getData,
  setProfile,
  normalizeMember,
  refreshClub,
  getMemberSince,
  renderProfile,
  renderPoints,
  renderAchievements,
  formatApiError,
  getLiveVisibility=()=>false,
  onLiveVisibilityChange,
}){
  let bound=false,newsletterUser=null,newsletterChoice=null,newsletterText='',initialCheckUser=null;
  let generation=0,verificationBusy=false,verificationQueued=false;
  // A phone can confirm the address without changing focus in this tab.
  const checkDelays=[5000,10000,15000,30000,60000,60000];
  let verificationTimer,checkStep=checkDelays.length;
  function stopVerificationWatch(){
    clearTimeout(verificationTimer);
    checkStep=checkDelays.length;
  }
  function scheduleVerification(){
    clearTimeout(verificationTimer);
    if(document.hidden||verificationBusy||checkStep>=checkDelays.length||getData().profile?.emailVerified)return;
    verificationTimer=setTimeout(()=>void verificationAction('auto'),checkDelays[checkStep++]);
  }
  function watchVerification(){
    refreshSendButton();
    checkStep=0;
    scheduleVerification();
  }
  function preferenceStatus(p){
    if(!p.subscribed)return 'Odběr novinek je vypnutý.';
    return p.eligibility?.status==='eligible'?'Odběr novinek je zapnutý.':'Volba je uložená. Odesílání na tuto adresu zůstává blokované. Obrať se na United tým.';
  }
  async function loadNewsletter(){
    const input=$('[data-account-form] [name=subscribed]'),user=getCurrentUser(),session=generation;
    if(!input||!user||getData().profile?.id!==user.uid||newsletterUser===user)return;
    if(!getData().profile.emailVerified){
      input.disabled=false;
      $('[data-account-newsletter-status]').textContent='Volbu odběru můžeš uložit po ověření e-mailu.';
      return;
    }
    newsletterUser=user;
    newsletterChoice=null;
    input.disabled=true;
    const status=$('[data-account-newsletter-status]');
    try{
      const p=await apiRequest('/api/me/mailing-preference');
      if(session!==generation||user!==getCurrentUser())return;
      if(typeof p?.subscribed!=='boolean')throw new Error('Invalid preference');
      newsletterChoice=p.subscribed;
      if(!input.hasAttribute('data-pending-choice'))input.checked=newsletterChoice;
      input.removeAttribute('data-pending-choice');
      input.disabled=false;
      newsletterText=input.checked===newsletterChoice?preferenceStatus(p):'Změnu odběru potvrď uložením profilu.';
      status.textContent=newsletterText;
    }catch{
      if(session===generation&&user===getCurrentUser()){
        status.textContent='Odběr se nepodařilo načíst. Profil můžeš uložit beze změny odběru.';
        newsletterUser=null;
      }
    }
  }

  let countdown;
  function refreshSendButton(){
    clearTimeout(countdown);
    const button=$('[data-verification-send]'),user=getCurrentUser();
    if(!button)return;
    const wait=user&&getData().profile?.id===user.uid&&!getData().profile.emailVerified?verificationWait(user):0;
    button.disabled=verificationBusy||wait>0;
    button.textContent=wait?'Poslat znovu za '+wait+' s':'Poslat ověřovací e-mail znovu';
    if(wait)countdown=setTimeout(refreshSendButton,1000);
  }
  function renderVerification(){
    const verified=getData().profile?.emailVerified===true;
    const badge=$('[data-account-verification]');
    badge.textContent=verified?'OVĚŘENÝ':'NEOVĚŘENÝ';
    badge.classList.toggle('is-verified',verified);
    $('.account-verification').classList.toggle('is-verified',verified);
    $('[data-verification-controls]').hidden=verified;
    $('[data-verification-address]').textContent=getCurrentUser()?.email||getData().profile?.email||'';
    refreshSendButton();
    if(verified){
      stopVerificationWatch();
      $('[data-verification-status]').textContent='E-mail je ověřený.';
    }
  }
  function verificationPending(busy){
    verificationBusy=busy;
    $('[data-verification-refresh]').disabled=busy;
    refreshSendButton();
  }
  async function verificationAction(action){
    const user=getCurrentUser(),session=generation,status=$('[data-verification-status]');
    const current=()=>session===generation&&getCurrentUser()===user&&getData().profile?.id===user.uid;
    if(!user||!current()||getData().profile.emailVerified)return;
    if(verificationBusy){
      // A return event can arrive while a lookup initiated before confirmation is pending.
      if(action==='auto')verificationQueued=true;
      return;
    }
    clearTimeout(verificationTimer);
    if(action!=='auto')checkStep=0;
    if(action!=='auto')status.textContent=action==='send'?'Odesílám…':'Kontroluji…';
    verificationPending(true);
    let sending=false;
    try{
      const firebase=getFirebase();
      await firebase.reload(user);
      if(!current())return;
      if(!user.emailVerified){
        if(action==='send'){
          sending=true;
          const result=await resendVerification(firebase,user);
          if(!current())return;
          if(result.requested)status.textContent='Žádost o odeslání byla přijata. Zkontroluj i spam.';
          if(result.retryAfter)status.textContent='Další zprávu si můžeš vyžádat po odpočtu.';
        }else if(action==='check'){
          status.textContent='Adresa zatím není ověřená. Otevři odkaz v posledním ověřovacím e-mailu.';
        }
        return;
      }
      const token=await user.getIdToken(true);
      if(!current())return;
      const {member}=await apiRequest('/api/me',{token});
      if(!current())return;
      if(member?.id!==user.uid||member.emailVerified!==true||!user.email||member.email?.toLowerCase()!==user.email.toLowerCase()){
        status.textContent='Portál zatím ověření nepotvrdil. Zkus kontrolu za chvíli znovu.';
        return;
      }
      // Do not repopulate form fields while the member is editing them.
      setProfile({...getData().profile,emailVerified:true,email:member.email});
      $('[data-account-email]').value=member.email;
      renderVerification();
      if(getLiveVisibility())$('[data-account-live-status]').textContent='Program LIVE je dostupný v menu.';
      void loadNewsletter();
      if(action!=='auto')status.textContent='E-mail je ověřený.';
    }catch(error){
      if(!current())return;
      if(error?.code==='auth/too-many-requests'){
        verificationQueued=false;
        stopVerificationWatch();
        status.textContent='Příliš mnoho požadavků. Zkus to později.';
      }else{
        if(['auth/user-token-expired','auth/invalid-user-token','auth/user-disabled'].includes(error?.code)){
          status.textContent='Přihlas se prosím znovu a zkontroluj ověření.';
        }else if(sending){
          status.textContent=verificationWait(user)?'Odeslání se nepodařilo potvrdit. Zkontroluj i spam.':'E-mail se nepodařilo odeslat. Zkus to znovu.';
        }else if(action!=='auto'||!status.textContent){
          status.textContent='Ověření se nepodařilo zkontrolovat. Zkus to znovu.';
        }
      }
    }finally{
      if(session===generation){
        verificationPending(false);
        const queued=verificationQueued;
        verificationQueued=false;
        if(current()&&!document.hidden&&!getData().profile.emailVerified){
          if(queued)void verificationAction('auto');
          else scheduleVerification();
        }
      }
    }
  }
  function checkVerification(){
    if(document.hidden){clearTimeout(verificationTimer);return}
    if(document.body.dataset.memberSection==='account')checkStep=0;
    void verificationAction('auto');
  }
  async function saveAccount(event){
    event.preventDefault();
    const user=getCurrentUser(),session=generation;
    if(!user)return toast('Nejdřív se přihlas.');
    const form=event.currentTarget,button=form.querySelector('button[type="submit"]');
    if(button.disabled||user.uid!==getData().profile?.id)return;
    const current=()=>user===getCurrentUser()&&session===generation;
    const fd=new FormData(form),status=$('[data-account-save-status]',form);
    const input=form.elements.subscribed,choice=input.checked;
    const changeNews=newsletterUser===user&&!input.disabled&&newsletterChoice!==null&&choice!==newsletterChoice;
    const newsStatus=$('[data-account-newsletter-status]');
    status.textContent='Ukládám…';
    setButtonBusy(button,true,'Ukládám profil…');
    if(newsletterChoice!==null)input.disabled=true;
    try{
      const payload=await apiRequest('/api/bootstrap',{method:'POST',body:{
        name:String(fd.get('name')||'').trim(),nickname:String(fd.get('nickname')||'').trim(),
        phone:String(fd.get('phone')||'').trim(),hideOnClub:fd.get('hideOnClub')==='on'
      }});
      if(!current())return;
      setProfile(normalizeMember(payload,getCurrentUser()));
      // A save started with an older token may finish after a successful check.
      if(user.emailVerified&&!getData().profile.emailVerified)checkVerification();
      let message='Profil byl uložen.';
      if(changeNews){
        newsStatus.textContent='Ukládám odběr…';
        try{
          const preference=await apiRequest('/api/me/mailing-preference',{method:'PUT',body:{subscribed:choice}});
          if(!current())return;
          if(preference?.subscribed!==choice)throw new Error('Preference not confirmed');
          newsletterChoice=choice;
          newsletterText=preferenceStatus(preference);
          newsStatus.textContent=newsletterText;
        }catch{
          if(!current())return;
          newsStatus.textContent='Změna odběru není potvrzená.';
          message='Profil je uložený. Odběr se nepodařilo uložit. Zkus to znovu.';
        }
      }
      renderProfile();renderAccount();
      status.textContent=message;
      try{await refreshClub()}catch{return}
      if(current()){renderPoints();renderAchievements()}
    }catch(error){
      if(current()){
        console.error('Member profile update failed',error);
        status.textContent=formatApiError(error);
      }
    }finally{
      if(current()){
        setButtonBusy(button,false);
        input.disabled=getData().profile.emailVerified&&newsletterChoice===null;
      }
    }
  }
  function renderAccount(){
    loadNewsletter();
    renderVerification();
    const user=getCurrentUser();
    if(user&&getData().profile?.id===user.uid&&initialCheckUser!==user){
      initialCheckUser=user;
      checkVerification();
    }
    const profile=getData().profile||{},form=$('[data-account-form]');
    const live=$('[data-account-live-visibility]');if(live)live.checked=getLiveVisibility();
    if(live?.checked&&!profile.emailVerified)$('[data-account-live-status]').textContent='Program LIVE se v menu zobrazí po ověření e-mailu.';
    const qr=$('[data-account-qr]'),markup=memberQrMarkup(profile.qrPayload);if(qr)qr.innerHTML=markup||'<p>Členský QR zatím není dostupný.</p>';
    const zoom=$('[data-account-qr-open]');if(zoom)zoom.hidden=!markup;
    if(form){if(form.elements.name)form.elements.name.value=profile.name||'';if(form.elements.nickname)form.elements.nickname.value=profile.nickname||'';if(form.elements.phone)form.elements.phone.value=profile.phone||'';if(form.elements.hideOnClub)form.elements.hideOnClub.checked=profile.hideOnClub===true;const email=$('[data-account-email]',form);if(email)email.value=profile.email||''}
    const code=$('[data-account-member-code]'),since=$('[data-account-since]');if(code)code.textContent=profile.memberCode||'—';if(since)since.textContent=getMemberSince()||'—';
  }
  function bind(){
    if(bound)return;bound=true;
    $('[data-verification-send]')?.addEventListener('click',()=>verificationAction('send'));
    $('[data-verification-refresh]')?.addEventListener('click',()=>verificationAction('check'));
    window.addEventListener('member:sectionchange',event=>{
      if(event.detail?.section==='account')checkVerification();
      else stopVerificationWatch();
    });
    window.addEventListener('storage',event=>{
      if(event.key==='e36VerificationAttempt:'+getCurrentUser()?.uid)refreshSendButton();
    });
    window.addEventListener('focus',checkVerification);
    window.addEventListener('pageshow',checkVerification);
    document.addEventListener('visibilitychange',checkVerification);
    $('[data-account-form]')?.addEventListener('submit',saveAccount);
    $('[data-account-form] [name=subscribed]')?.addEventListener('change',event=>{
      $('[data-account-save-status]').textContent='';
      if(!getData().profile.emailVerified){
        event.target.setAttribute('data-pending-choice','');
        $('[data-account-newsletter-status]').textContent='Volbu odběru můžeš uložit po ověření e-mailu.';
        return;
      }
      $('[data-account-newsletter-status]').textContent=event.target.checked===newsletterChoice
        ?newsletterText:'Změnu odběru potvrď tlačítkem Uložit profil.';
    });
    $('[data-account-live-visibility]')?.addEventListener('change',async event=>{const input=event.currentTarget,status=$('[data-account-live-status]'),user=getCurrentUser();input.disabled=true;status.textContent='Ukládám nastavení…';try{if(await onLiveVisibilityChange?.(input.checked)===false){if(getCurrentUser()!==user)return;input.checked=getLiveVisibility();status.textContent='Nastavení se nezměnilo. Nejdřív dokonči nebo opusť rozpracovaný LIVE.';return}if(getCurrentUser()===user)status.textContent=!input.checked?'Program LIVE je skrytý.':getData().profile.emailVerified?'Program LIVE je dostupný v menu.':'Program LIVE se v menu zobrazí po ověření e-mailu.'}catch{if(getCurrentUser()===user){input.checked=getLiveVisibility();status.textContent='Nastavení se nepodařilo uložit. Zkus to znovu.'}}finally{input.disabled=false}});
    const dialog=$('[data-account-qr-dialog]');let qrOpener=null;
    function finishQr(){dialog?.close();document.body.classList.remove('account-qr-open');const target=qrOpener;qrOpener=null;requestAnimationFrame(()=>target?.focus({preventScroll:true}))}
    function closeQr(){if(!dialog?.open)return;if(history.state?.accountQr)history.back();else finishQr()}
    $('[data-account-qr-open]')?.addEventListener('click',event=>{const markup=memberQrMarkup(getData().profile?.qrPayload);if(!markup)return;qrOpener=event.currentTarget;dialog.querySelector('[data-account-qr-full]').innerHTML=markup;history.pushState({...history.state,accountQr:true},'');dialog.showModal();document.body.classList.add('account-qr-open')});
    dialog?.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('[data-account-qr-close]'))closeQr()});
    dialog?.addEventListener('cancel',event=>{event.preventDefault();closeQr()});
    window.addEventListener('popstate',()=>{if(dialog?.open&&!history.state?.accountQr)finishQr()});
  }

  function reset(){
    generation++;
    stopVerificationWatch();
    verificationQueued=false;
    newsletterUser=initialCheckUser=newsletterChoice=null;
    $('[data-account-live-status]').textContent='';
    verificationPending(false);
    clearTimeout(countdown);
    $('[data-verification-address]').textContent='';
    $('[data-verification-status]').textContent='';
    $('[data-account-save-status]').textContent='';
    $('[data-account-newsletter-status]').textContent='Načítám odběr…';
    const input=$('[data-account-form] [name=subscribed]');
    input.checked=false;input.removeAttribute('data-pending-choice');
    input.disabled=true;
    setButtonBusy($('[data-account-form] [type=submit]'),false);
    const dialog=$('[data-account-qr-dialog]');dialog?.close();if(history.state?.accountQr){const state={...history.state};delete state.accountQr;history.replaceState(state,'')}document.body.classList.remove('account-qr-open');$('[data-account-qr-full]')?.replaceChildren();$('[data-account-qr]')?.replaceChildren()}
  return {bind,render:renderAccount,watchVerification,reset};
}
