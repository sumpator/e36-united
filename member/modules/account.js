import {resendVerification} from '../registration-verification.js?v=20261023-mail1';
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
  let bound=false,newsletterUser=null,newsletterSequence=0;
  function preferenceStatus(p){return p.subscribed?(p.eligibility?.status==='eligible'?'Odběr novinek je zapnutý.':'Volba je uložená. Odesílání na tuto adresu zůstává blokované; obrať se na United tým.'):'Odběr novinek je vypnutý.';}
  async function loadNewsletter(){const form=$('[data-account-newsletter-form]'),user=getCurrentUser();if(!form||!user||getData().profile?.id!==user.uid||newsletterUser===user)return;newsletterUser=user;const seq=++newsletterSequence;try{const p=await apiRequest('/api/me/mailing-preference');if(seq!==newsletterSequence||user!==getCurrentUser())return;form.elements.subscribed.checked=p.subscribed;form.elements.subscribed.disabled=false;form.querySelector('button').disabled=false;$('[data-account-newsletter-status]').textContent=preferenceStatus(p)}catch{if(user===getCurrentUser()){$('[data-account-newsletter-status]').textContent='Odběr se nepodařilo načíst. Otevři účet znovu pro opakování.';newsletterUser=null}}}


  let verificationBusy=false;
  async function verificationAction(refresh=false){
    const user=getCurrentUser(),status=$('[data-verification-status]');if(!user||verificationBusy)return;
    verificationBusy=true;const buttons=[...document.querySelectorAll('[data-verification-send],[data-verification-refresh]')];buttons.forEach(b=>b.disabled=true);
    try{
      const firebase=getFirebase();
      if(refresh){
        await firebase.reload(user);await user.getIdToken(true);if(user!==getCurrentUser())return;
        if(!user.emailVerified){status.textContent='Adresa zatím není ověřená. Otevři odkaz v e-mailu a zkus znovu.';return}
        const p=getData().profile||{};
        const response=await apiRequest('/api/bootstrap',{method:'POST',body:{name:p.name||'',nickname:p.nickname||'',phone:p.phone||'',hideOnClub:p.hideOnClub===true}});
        if(user!==getCurrentUser())return;setProfile(normalizeMember(response,user));renderProfile();renderAccount();status.textContent='E-mail je ověřený.';
      }else{
        const result=await resendVerification(firebase,user);
        if(user!==getCurrentUser())return;
        status.textContent=result.requested?'Ověřovací e-mail byl odeslán. Zkontroluj i spam a po otevření odkazu klikni na Zkontrolovat ověření.':result.retryAfter?'Další e-mail můžeš vyžádat za '+result.retryAfter+' sekund.':'E-mail už je ověřený. Klikni na Zkontrolovat ověření.';
      }
    }catch(error){if(user===getCurrentUser())status.textContent=error?.code==='auth/too-many-requests'?'Příliš mnoho požadavků. Vyčkej a zkus to později.':'Ověření se nepodařilo. Zkontroluj připojení a zkus znovu.'}
    finally{verificationBusy=false;buttons.forEach(b=>b.disabled=false)}
  }
  function renderAccount(){
    loadNewsletter();
    const verificationControls=$('[data-verification-controls]');if(verificationControls)verificationControls.hidden=getData().profile?.emailVerified===true;
    const profile=getData().profile||{},form=$('[data-account-form]');
    const live=$('[data-account-live-visibility]');if(live)live.checked=getLiveVisibility();
    const qr=$('[data-account-qr]'),markup=memberQrMarkup(profile.qrPayload);if(qr)qr.innerHTML=markup||'<p>Členský QR zatím není dostupný.</p>';
    const zoom=$('[data-account-qr-open]');if(zoom)zoom.hidden=!markup;
    if(form){if(form.elements.name)form.elements.name.value=profile.name||'';if(form.elements.nickname)form.elements.nickname.value=profile.nickname||'';if(form.elements.phone)form.elements.phone.value=profile.phone||'';if(form.elements.hideOnClub)form.elements.hideOnClub.checked=profile.hideOnClub===true;const email=$('[data-account-email]',form);if(email)email.value=profile.email||''}
    const code=$('[data-account-member-code]'),since=$('[data-account-since]'),verification=$('[data-account-verification]');if(code)code.textContent=profile.memberCode||'—';if(since)since.textContent=getMemberSince()||'—';if(verification){verification.textContent=profile.emailVerified?'OVĚŘENÝ':'NEOVĚŘENÝ';verification.classList.toggle('is-verified',profile.emailVerified)}
  }
  function bind(){
    if(bound)return;bound=true;
    $('[data-verification-send]')?.addEventListener('click',()=>verificationAction());
    $('[data-verification-refresh]')?.addEventListener('click',()=>verificationAction(true));
    $('[data-account-live-visibility]')?.addEventListener('change',async event=>{const input=event.currentTarget,status=$('[data-account-live-status]'),user=getCurrentUser();input.disabled=true;status.textContent='Ukládám nastavení…';try{if(await onLiveVisibilityChange?.(input.checked)===false){if(getCurrentUser()!==user)return;input.checked=getLiveVisibility();status.textContent='Nastavení se nezměnilo. Nejdřív dokonči nebo opusť rozpracovaný LIVE.';return}if(getCurrentUser()===user)status.textContent=input.checked?'Program LIVE je dostupný v menu.':'Program LIVE je skrytý.'}catch{if(getCurrentUser()===user){input.checked=getLiveVisibility();status.textContent='Nastavení se nepodařilo uložit. Zkus to znovu.'}}finally{input.disabled=false}});
    $('[data-account-newsletter-form]')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget,user=getCurrentUser(),seq=++newsletterSequence,button=form.querySelector('button');if(!user||form.elements.subscribed.disabled)return;const choice=form.elements.subscribed.checked;button.disabled=true;form.elements.subscribed.disabled=true;$('[data-account-newsletter-status]').textContent='Ukládám odběr…';try{const p=await apiRequest('/api/me/mailing-preference',{method:'PUT',body:{subscribed:choice}});if(user!==getCurrentUser()||seq!==newsletterSequence)return;form.elements.subscribed.checked=p.subscribed;$('[data-account-newsletter-status]').textContent=preferenceStatus(p)}catch{if(user===getCurrentUser())$('[data-account-newsletter-status]').textContent='Uložení selhalo. Volba zůstala rozepsaná; zkus Uložit odběr znovu.'}finally{if(user===getCurrentUser()){button.disabled=false;form.elements.subscribed.disabled=false}}});
    const dialog=$('[data-account-qr-dialog]');let qrOpener=null;
    function finishQr(){dialog?.close();document.body.classList.remove('account-qr-open');const target=qrOpener;qrOpener=null;requestAnimationFrame(()=>target?.focus({preventScroll:true}))}
    function closeQr(){if(!dialog?.open)return;if(history.state?.accountQr)history.back();else finishQr()}
    $('[data-account-qr-open]')?.addEventListener('click',event=>{const markup=memberQrMarkup(getData().profile?.qrPayload);if(!markup)return;qrOpener=event.currentTarget;dialog.querySelector('[data-account-qr-full]').innerHTML=markup;history.pushState({...history.state,accountQr:true},'');dialog.showModal();document.body.classList.add('account-qr-open')});
    dialog?.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('[data-account-qr-close]'))closeQr()});
    dialog?.addEventListener('cancel',event=>{event.preventDefault();closeQr()});
    window.addEventListener('popstate',()=>{if(dialog?.open&&!history.state?.accountQr)finishQr()});
    $('[data-account-form]')?.addEventListener('submit',async event=>{
      event.preventDefault();const currentUser=getCurrentUser();if(!currentUser)return toast('Nejdřív se přihlas.');
      const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),fd=new FormData(form);const status=$('[data-account-save-status]',form);if(status)status.textContent='Ukládám…';setButtonBusy(button,true,'Ukládám profil…');
      try{const payload=await apiRequest('/api/bootstrap',{method:'POST',body:{name:String(fd.get('name')||'').trim(),nickname:String(fd.get('nickname')||'').trim(),phone:String(fd.get('phone')||'').trim(),hideOnClub:fd.get('hideOnClub')==='on'}});setProfile(normalizeMember(payload,getCurrentUser()));await refreshClub();renderProfile();renderAccount();renderPoints();renderAchievements();if(status)status.textContent='Profil byl uložen.'}
      catch(error){console.error('Member profile update failed',error);if(status)status.textContent=formatApiError(error)}
      finally{setButtonBusy(button,false)}
    });
  }

  function reset(){newsletterSequence++;newsletterUser=null;const newsletter=$('[data-account-newsletter-form]');if(newsletter){newsletter.reset();newsletter.elements.subscribed.disabled=true;newsletter.querySelector('button').disabled=true;}const dialog=$('[data-account-qr-dialog]');dialog?.close();if(history.state?.accountQr){const state={...history.state};delete state.accountQr;history.replaceState(state,'')}document.body.classList.remove('account-qr-open');$('[data-account-qr-full]')?.replaceChildren();$('[data-account-qr]')?.replaceChildren()}
  return {bind,render:renderAccount,reset};
}
