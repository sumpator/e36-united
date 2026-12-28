import {profileInput, recoveryProfile, confirmedMissingProfile, withProfileWriter, checkedProfile, entryFailure} from './member/profile-entry.js?v=20261226-auth2';
import {authRecoveryCopy,authPersistenceNotice,authDiagnostic} from './united-auth.js?v=20261101-auth1';
import { firebaseConfig, portalConfig } from './firebase-config.js?v=20260924-merch2';
import { renderAccountLinks } from './public-member-state.js?v=20261221-united1';
import { showArrivalInvitation } from './member/arrival-invite.js?v=20261227-reset1';
import { performMemberLogout } from './member-logout.js?v=20260826-predeploy-fix';
import { createMemberApiClient } from './member/api.js?v=20261028-flow2';
import { loadMemberSessionSnapshot } from './member/refresh.js?v=20260907-feedback';
import { apiError, authError, authOrApiError, createAccountAttempt, createMemberSession } from './member/session.js?v=20261218-signup1';
import { createMemberData as defaultData, normalizeMember as normalizeMemberState } from './member/state.js?v=20261031-pixel1';
import { $, $$, setButtonBusy, toast } from './member/ui.js?v=20260924-merch2';
import { createMemberShell } from './member/shell.js?v=20261226-auth2';
import { createMemberOverview } from './member/modules/overview.js?v=20261225-flow1';
import { createMemberGarage } from './member/modules/garage.js?v=20261226-auth2';
import { createMemberPhotos } from './member/modules/photos.js?v=20261221-united1';
import { createMemberPlanner } from './member/modules/planner/index.js?v=20261226-auth2';
import {verifyNewPasswordAccount} from './member/registration-verification.js?v=20261222-action1';
import { formatCzk } from './member/modules/planner/payments.js?v=20261225-flow1';
import { createMemberClub } from './member/modules/club/index.js?v=20261228-history1';
import { achievementIcon, pictogram } from './member/modules/club/points.js?v=20261221-united1';
import { createMemberAccount } from './member/modules/account.js?v=20261227-reset1';
import { createMemberLive } from './member/modules/live.js?v=20261221-united1';
import { createMemberMerch } from './member/modules/merch.js?v=20261225-flow1';
import './member/club-tabs.js?v=20261030-refine1';
import { ACCOUNT_USED_KEY, accountAuthMode, rememberAccountUse, resolveAccountIntent } from './member/deep-links.js?v=20261028-entry1';
import { renderMemberAvailability } from './member/availability.js?v=20261030-refine1';
import { isAuthorizationFailure } from './member/refresh.js?v=20260907-feedback';

const apiBaseUrl=(portalConfig.apiBaseUrl||'https://api.e36united.cz').replace(/\/$/,'');
const memberSession=createMemberSession({config:firebaseConfig,onStateChange:handleUnitedAuthState});
const {request:memberApiRequest,requestForm:apiRequestForm,requestBlob:apiRequestBlob}=createMemberApiClient({baseUrl:apiBaseUrl,getCurrentUser:currentActor});
// Capture the current entry budget at request creation, including module-owned reads.
function apiRequest(path,options={}){
  const deadlineAt=accountAttempt?.active&&(!options.method||options.method==='GET')?accountAttempt.deadlineAt:undefined;
  return memberApiRequest(path,deadlineAt===undefined?options:{...options,deadlineAt:options.deadlineAt??deadlineAt});
}
const memberMerch=createMemberMerch({request:apiRequest,getUser:()=>memberSession.currentUser});
const memberUrlParams=new URLSearchParams(window.location.search);
let accountLinkState={status:'loading'};
function renderMemberAccountLinks(state){accountLinkState=state;renderAccountLinks(state)}
window.addEventListener('storage',event=>{if(event.key===ACCOUNT_USED_KEY||event.key===null)renderAccountLinks(accountLinkState)});
let accountEntryIntent=resolveAccountIntent(location.href),entryRevision=0,entryConsumed=false,arrivalInvitationController=null;
function invalidateEntryNavigation(){entryRevision++;entryConsumed=true;arrivalInvitationController?.abort();arrivalInvitationController=null;memberLive?.cancelEntry()}
function consumeEntryNavigation(revision){
  if(entryConsumed||revision!==entryRevision)return null;
  entryConsumed=true;
  const url=new URL(location.href);for(const key of ['intent','returnTo','mode'])url.searchParams.delete(key);
  if(accountEntryIntent.returnTo)url.searchParams.set('returnTo',accountEntryIntent.returnTo);
  for(const [key,value] of Object.entries(accountEntryIntent.context||{}))url.searchParams.set(key,value);
  history.replaceState(history.state,'',url);
  if(accountEntryIntent.interrupted){
    const {id,section}=accountEntryIntent.interrupted;
    delete accountEntryIntent.interrupted;
    if(id===data.profile.id && id===currentActor()?.uid)accountEntryIntent.section=section;
  }
  return accountEntryIntent;
}

let data=defaultData();
let memberPlanner=null,memberShell=null,memberLive=null;
let startupErrors={},lastPlannerDraftResult=null;
let optionalReadState={club:'pending',photos:'pending'};
let sessionAttempt=0,accountAttempt=null,accountNeedsRetry=false,accountWritePending=false;
let signingOut=false,authUnavailable=false;
const pendingProfiles=new WeakMap();
function currentActor(){
  const user=memberSession.currentUser;
  return user && memberSession.firebase?.auth.currentUser===user ? user : null;
}
function ownsAttempt(user,attempt){
  return attempt===accountAttempt && attempt.active && user===memberSession.firebase?.auth.currentUser;
}
function beginAccountAttempt(startedAt=Date.now()){
  accountAttempt?.finish();accountNeedsRetry=false;
  const attempt=createAccountAttempt({startedAt,onSlow:()=>showAuthStatus({title:'Připojení trvá déle.',copy:'Stále ověřuji účet. Do chvíle nabídnu výsledek nebo nové načtení.'}),onTimeout:()=>{
    accountNeedsRetry=true;sessionAttempt++;memberSession.authFlowActive=false;
    $$('[data-auth-form] button[type=submit]').forEach(button=>setButtonBusy(button,false));
    showAuthStatus({title:'Účet se nepodařilo načíst včas.',copy:accountWritePending?'Požadavek na účet mohl proběhnout. Obnov načtení. Účet znovu nezakládej.':'Zkontroluj připojení a obnov načtení. Uložené přihlášení jsme nezměnili.',retry:true,switchAccount:Boolean(memberSession.firebase?.auth.currentUser),reference:'ČAS-'+(attempt.stage||'ÚČET')});
  }});accountAttempt=attempt;return attempt;
}
const trackOnboarding=stage=>apiRequest('/api/onboarding',{method:'POST',body:{stage}}).catch(error=>console.warn('Onboarding tracking unavailable',error));
function resetMemberState({leaving=false}={}){
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  $('[data-toast]')?.classList.remove('is-visible');
  optionalReadState={club:'pending',photos:'pending'};
  startupErrors={};lastPlannerDraftResult=null;
  resetGarage();resetMemberPhotos();memberClub.reset();memberPlanner.reset({leaving});
  memberLive?.reset();memberMerch.reset();memberAccount.reset();memberOverview?.resetOnboarding();
  data=defaultData();renderAll();
}
function normalizeMember(payload,user=memberSession.currentUser){return normalizeMemberState(payload,user)}
function renderOptionalReadState(){
  const club=$('[data-member-panel="club"]'),clubPending=optionalReadState.club==='pending',clubReady=optionalReadState.club==='ready';
  if(club){
    club.setAttribute('aria-busy',String(clubPending));
    [...club.children].filter(node=>!node.hasAttribute('data-domain-retry-state')&&!node.hasAttribute('data-club-loading-state')).forEach(node=>{
      if(!clubReady){if(!node.hasAttribute('data-club-read-hidden'))node.dataset.clubReadHidden=String(node.hidden);node.hidden=true}
      else if(node.hasAttribute('data-club-read-hidden')){node.hidden=node.dataset.clubReadHidden==='true';delete node.dataset.clubReadHidden}
    });
    let status=club.querySelector('[data-club-loading-state]');
    if(clubPending&&!status){status=document.createElement('p');status.dataset.clubLoadingState='';status.setAttribute('role','status');status.textContent='Načítám United Club…';club.prepend(status)}
    if(!clubPending)status?.remove();
  }
  if(!clubReady){
    $$('[data-overview-points],[data-attendance-count]').forEach(node=>node.textContent='—');
    const fill=$('[data-overview-points-fill]');if(fill)fill.style.width='0%';
    const featured=$('[data-featured-achievements]');if(featured)featured.textContent=clubPending?'Načítám klubové údaje…':'Klubové údaje nejsou dostupné.';
  }
  const photos=$('[data-member-gallery-list]'),photosPending=optionalReadState.photos==='pending';
  if(photos){
    photos.hidden=optionalReadState.photos!=='ready';photos.setAttribute('aria-busy',String(photosPending));
    if(optionalReadState.photos!=='ready'){const more=$('[data-member-gallery-more]');if(more)more.hidden=true}
    let status=photos.parentElement.querySelector('[data-photos-loading-state]');
    if(photosPending&&!status){status=document.createElement('p');status.dataset.photosLoadingState='';status.setAttribute('role','status');status.textContent='Načítám tvoje fotografie…';photos.before(status)}
    if(!photosPending)status?.remove();
  }
}
function renderMemorySessionNotice(){
  const root=$('[data-app-view] .member-content');if(!root)return;
  let notice=root.querySelector('[data-memory-session-notice]');
  const persistenceCopy=authPersistenceNotice(memberSession.firebase?.persistence);
  const memory=!!persistenceCopy&&data.profile?.id===memberSession.currentUser?.uid&&Boolean(memberSession.currentUser);
  if(!memory){notice?.remove();return}
  if(!notice){notice=document.createElement('aside');notice.className='member-domain-error';notice.dataset.memorySessionNotice='';notice.setAttribute('role','status');notice.textContent=persistenceCopy;root.prepend(notice)}
}
function renderMemberDomains(){renderMemberAvailability(startupErrors,retryMemberDomain,{hasHandoff:memberPlanner.hasActiveHandoff()});renderOptionalReadState()}


async function ensureMemberProfile(user,attempt,registration){
  const options={deadlineAt:attempt.deadlineAt};
  const check=()=>{
    if(!ownsAttempt(user,attempt)||currentActor()!==user)throw new Error('api_auth_required');
  };
  const read=async()=>{
    attempt.stage='PROFIL';
    const result=await apiRequest('/api/me',options);
    check();
    return result;
  };
  const save=async body=>{
    check();
    attempt.stage='ZALOŽENÍ';
    try{
      return await apiRequest('/api/bootstrap',{...options,method:'POST',body});
    }catch(error){
      check();
      // A lost response may follow a successful commit. Read before doing
      // anything else. Never replay a write on a network or server error.
      if(error.status && error.status<500)throw error;
      const confirmed=await read();
      if(confirmed?.profileExists!==true){attempt.stage='ZALOŽENÍ';throw error}
      return confirmed;
    }
  };
  check();
  // bootstrap returns the same authoritative member as GET /api/me.
  let payload=registration?await withProfileWriter(attempt.deadlineAt,()=>save(registration)):await read();
  if(!registration && confirmedMissingProfile(payload,user)){
    payload=await withProfileWriter(attempt.deadlineAt,async()=>{
      check();
      // The first GET may have crossed a successful signup in another tab.
      // Never use that stale result to overwrite the submitted profile.
      const latest=await read();
      return confirmedMissingProfile(latest,user)?save(pendingProfiles.get(user)||recoveryProfile(user)):latest;
    });
  }
  check();
  const member=checkedProfile(payload,user,normalizeMember);
  pendingProfiles.delete(user);
  return member;
}

async function openAuthenticatedSession(user,{quiet=false,isCurrent,attempt,registration}){
  const navigationRevision=entryRevision;
  if(!registration)void trackOnboarding('seen');
  const member=await attempt.wait(ensureMemberProfile(user,attempt,registration));
  if(!isCurrent())return;
  void trackOnboarding('profile');
  attempt.stage='PORTÁL';
  const {cars,reservation,plannerDraftResult,club,errors}=await attempt.wait(loadMemberSessionSnapshot({
    loadCars:loadCarsFromApi,
    loadReservation:()=>memberPlanner.loadCurrentReservation(),
    loadPlannerDraft:()=>memberPlanner.loadServerPlannerDraft(),
    loadClub:async()=>null,
    loadGallery:async()=>[],
    onCarsError:error=>console.warn('Cars API unavailable',error),
    onGalleryError:error=>{console.warn('Gallery status unavailable',error);handleMemberGalleryLoadError()},
  }));
  if(!isCurrent())return;
  attempt.stage='ZOBRAZENÍ';
  startupErrors=errors;lastPlannerDraftResult=plannerDraftResult;
  optionalReadState={club:'pending',photos:'pending'};
  data={...defaultData(),profile:member,cars,reservation,club:club||defaultData().club};
  rememberAccountUse();renderMemberAccountLinks({status:'authenticated'});
  setMode('AUTH + PROFIL LIVE');
  showApp();
  memberSession.authFlowActive=false;
  $$('[data-auth-form] button[type=submit]').forEach(button=>setButtonBusy(button,false));
  attempt.finish();
  renderMemorySessionNotice();
  void memberClub.load().then(club=>{if(isCurrent()){optionalReadState.club='ready';data.club=club;memberOverview.renderMemberCard();memberClub.renderPoints();memberClub.renderAchievements();memberClub.renderMembers();memberClub.renderHistory();memberClub.renderRewards();renderMemberHero();renderMemberDomains()}}).catch(error=>{if(isCurrent()){optionalReadState.club='error';startupErrors.club=error;renderMemberDomains()}});
  void loadMemberGallery().then(()=>{if(isCurrent()){optionalReadState.photos='ready';renderMemberGallery();renderMemberDomains()}}).catch(error=>{if(isCurrent()){optionalReadState.photos='error';startupErrors.photos=error;handleMemberGalleryLoadError();renderMemberDomains()}});
  memberMerch.startup();
  if(!errors.reservation)await memberPlanner.applyPlannerDraft(plannerDraftResult,{isCurrent});
  if(!isCurrent())return;
  const intent=consumeEntryNavigation(navigationRevision);
  if(intent?.kind==='public'){location.replace(intent.destination);return}
  const initialSection=intent?.section;
  if(initialSection==='live'){
    openSection('overview');
    await memberLive.startup({requested:true});
    if(!isCurrent())return;
  }else if(initialSection){
    openSection(initialSection);
    void memberLive.probe();
  }else void memberLive.probe();
  renderMemberDomains();
  void trackOnboarding('portal');
  if(!quiet)toast(`Přihlášen jako ${member.nickname||member.name}.`);
  if(intent&&initialSection!=='live'){
    arrivalInvitationController=new AbortController();
    const signal=arrivalInvitationController.signal;
    void showArrivalInvitation({request:apiRequest,user,firebase:memberSession.firebase,signal,isCurrent:()=>isCurrent()&&!signal.aborted,openAccount:()=>openSection('account')});
  }
}

async function retryMemberDomain(key){
  const user=currentActor(),revision=sessionAttempt;
  if(!user)return;
  const current=()=>user===currentActor()&&revision===sessionAttempt;
  try{
    if(key==='garage'){const cars=await loadCarsFromApi();if(!current())return;data.cars=cars}
    if(key==='reservation'){const reservation=await memberPlanner.loadCurrentReservation();if(!current())return;data.reservation=reservation}
    if(key==='club'){const club=await memberClub.load();if(!current())return;data.club=club;optionalReadState.club='ready'}
    if(key==='photos'){await loadMemberGallery();if(!current())return;optionalReadState.photos='ready'}
    if(key==='planner'){
      const draft=await memberPlanner.loadServerPlannerDraft();if(!current())return;lastPlannerDraftResult=draft;
      if(!lastPlannerDraftResult.available)throw lastPlannerDraftResult.error;
    }
    delete startupErrors[key];
    renderAll();
    if(['reservation','planner'].includes(key)&&!startupErrors.reservation)await memberPlanner.applyPlannerDraft(lastPlannerDraftResult,{isCurrent:current});
  }catch(error){
    if(!current())return;
    if(isAuthorizationFailure(error)){await restoreAuthenticatedSession(user);return}
    startupErrors[key]=error;toast('Stále nedostupné. Zkus to prosím za chvíli.');
  }
  renderMemberDomains();
}

async function restoreAuthenticatedSession(user,{quiet=true,attempt=beginAccountAttempt(),registration}={}){
  if(!ownsAttempt(user,attempt))return false;
  arrivalInvitationController?.abort();arrivalInvitationController=null;
  const attemptNumber=++sessionAttempt;
  if(data.profile?.id&&data.profile.id!==user.uid)resetMemberState();
  memberSession.currentUser=user;
  renderMemberAccountLinks({status:'authenticated'});
  const isCurrent=()=>attemptNumber===sessionAttempt&&user===currentActor();
  showAuthStatus({title:'Načítám tvůj United.',copy:'Připravuji profil, garáž a aktuální stav srazu.'});
  try{await openAuthenticatedSession(user,{quiet,isCurrent,attempt,registration});return isCurrent()}
  catch(error){
    if(!isCurrent())return false;
    attempt.finish();
    const failure=entryFailure(error,attempt.stage);
    console.error('Unable to restore member session',failure.reference);
    resetMemberState();
    setMode('AUTH OK · PROFIL NEDOSTUPNÝ');
    showAuthStatus({title:'Profil se nepodařilo otevřít.',...failure,retry:true,switchAccount:true});
    return false;
  }
}

function leaveAccount(){
  accountAttempt?.finish();accountAttempt=null;accountNeedsRetry=false;
  sessionAttempt++;memberSession.authFlowActive=false;accountWritePending=false;
  invalidateEntryNavigation();
  accountEntryIntent={kind:'member',section:'overview'};entryConsumed=false;
  memberPortalNavigation?.close({restoreFocus:false});closeMainMenu();
  memberSession.currentUser=null;
  renderMemberAccountLinks({status:'anonymous'});
  // Discard the previous account's deep links (including order, reservation
  // and invitation identifiers) without touching unrelated browser storage.
  history.replaceState(null,'',location.pathname+'?mode=login');
  resetMemberState({leaving:true});resetAuthForms();activateAuthTab('login');showAuth();setMode('AUTH READY');
}

async function handleUnitedAuthState(state){
  renderMemberAccountLinks(state);
  if(state.status!=='anonymous'&&resetDialog.open)resetDialog.close();
  if(state.status==='loading'){
    if(!accountAttempt?.active)beginAccountAttempt(state.startedAt);
    showAuthStatus(state.slow?{title:'Připojení trvá déle.',copy:'Stále ověřuji účet. Do chvíle nabídnu výsledek nebo nové načtení.'}:undefined);setMode('AUTH LOADING');return;
  }
  if(state.status==='error'){
    authUnavailable=true;accountAttempt?.finish();sessionAttempt++;
    memberSession.authFlowActive=false;
    console.error('Firebase Auth initialization failed',authDiagnostic(state));
    if(memberSession.currentUser){memberSession.currentUser=null;resetMemberState()}
    setMode('AUTH NEDOSTUPNÝ');
    showAuthStatus({title:'Přihlášení se nepodařilo ověřit.',copy:authRecoveryCopy(state),retry:true,reference:'ÚČET-'+(state.stage==='sdk'?'SDK':'OBNOVA')});
    return;
  }
  authUnavailable=false;
  if(signingOut)return; // signOut completion reconciles the final SDK state.
  if(state.status==='anonymous'){
    if(memberSession.currentUser || memberSession.authFlowActive || accountNeedsRetry){
      // Another tab signed out. Retain only the panel name for the same
      // confirmed account. Explicit sign-out and switching still start fresh.
      const id=data.profile?.id,section=document.body.dataset.memberSection;
      const resume=id && id===memberSession.currentUser?.uid && section && section!=='live';
      leaveAccount();
      if(resume)accountEntryIntent.interrupted={id,section};
      return;
    }
    accountAttempt?.finish();sessionAttempt++;
    resetMemberState();showAuth();setMode('AUTH READY');return;
  }
  const user=state.user;
  if(!user || user!==memberSession.firebase?.auth.currentUser)return;
  // Suppress only the echo of our own operation. Logout and identity changes
  // from another tab must invalidate in-flight reads even during registration.
  if(memberSession.currentUser && memberSession.currentUser!==user){
    leaveAccount();renderMemberAccountLinks(state);
  }else if(memberSession.authFlowActive){
    memberSession.currentUser=user;
    return;
  }else if(accountNeedsRetry){
    memberSession.currentUser=user;
    showAuthStatus({title:'Přihlášení je potvrzené.',copy:'Účet už máš. Pokračuj načtením profilu.',retry:true,switchAccount:true});
    return;
  }
  if(currentActor()===user&&(accountAttempt?.active||data.profile?.id===user.uid))return;
  await restoreAuthenticatedSession(user,{attempt:accountAttempt?.active?accountAttempt:beginAccountAttempt()});
}

async function initFirebase(){
  // Production auth must fail closed. Remove legacy preview/session state so it can never authenticate a user.
  try{['e36UnitedMemberPreviewV19','e36UnitedMemberPreviewV18','e36UnitedMemberSessionV19'].forEach(key=>localStorage.removeItem(key))}catch(error){console.debug('Legacy preview storage cleanup is unavailable.',error)}
  showAuthStatus();
  await memberSession.initialize();
}

$$('[data-auth-switch]').forEach(btn=>btn.addEventListener('click',()=>activateAuthTab(btn.dataset.authSwitch)));
$$('[data-auth-tab]').forEach(btn=>btn.addEventListener('click',()=>activateAuthTab(btn.dataset.authTab)));
function formError(form,message,field){
  const alert=$('[data-auth-error]',form);
  alert.textContent=message;
  (field||alert).focus();
}
function clearAuthFeedback(){
  $$('[data-auth-error]').forEach(alert=>alert.textContent='');
  $$('[data-toggle-password]').forEach(button=>{
    button.parentElement.querySelector('input').type='password';
    button.setAttribute('aria-label','Zobrazit heslo');
  });
}
$$('[data-auth-form]').forEach(form=>{
  form.addEventListener('input',()=>{$('[data-auth-error]',form).textContent=''});
  form.addEventListener('reset',clearAuthFeedback);
});
$$('[data-auth-switch],[data-auth-tab]').forEach(btn=>btn.addEventListener('click',clearAuthFeedback));
$$('[data-toggle-password]').forEach(button=>button.addEventListener('click',()=>{
  const input=button.parentElement.querySelector('input');
  input.type=input.type==='password'?'text':'password';
  button.setAttribute('aria-label',input.type==='password'?'Zobrazit heslo':'Skrýt heslo');
}));

$('[data-auth-form="login"]')?.addEventListener('submit',async event=>{
  event.preventDefault();
  if(memberSession.authFlowActive||accountAttempt?.active)return;
  const firebase=memberSession.firebase;
  if(!firebase)return formError(event.currentTarget,'Přihlášení teď není dostupné.');
  const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),fd=new FormData(form);
  const email=String(fd.get('email')||'').trim().toLowerCase(),password=String(fd.get('password')||'');
  resetMemberState();showAuth();
  memberSession.authFlowActive=true;setButtonBusy(button,true,'Přihlašuji…');
  const attempt=beginAccountAttempt();showAuthStatus({title:'Přihlašuji tě.',copy:'Ověřuji účet a načítám profil.'});
  let credential=null;
  try{
    credential=await attempt.wait(firebase.signInWithEmailAndPassword(firebase.auth,email,password));
  }catch(error){
    if(attempt.active)console.warn('Login failed',authDiagnostic({error}).code);
    if(accountAttempt===attempt&&attempt.active){attempt.finish();memberSession.currentUser=null;resetMemberState();showAuth();setMode('AUTH READY');formError(form,authOrApiError(error))}
  }
  if(credential&&ownsAttempt(credential.user,attempt)){
    memberSession.currentUser=credential.user;form.reset();
    await restoreAuthenticatedSession(credential.user,{quiet:false,attempt});
  }
  if(accountAttempt===attempt){memberSession.authFlowActive=false;setButtonBusy(button,false)}
});

$('[data-auth-form="register"]')?.addEventListener('submit',async event=>{
  event.preventDefault();
  if(memberSession.authFlowActive||accountAttempt?.active)return;
  const firebase=memberSession.firebase;
  if(!firebase)return formError(event.currentTarget,'Registrace teď není dostupná.');
  const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),fd=new FormData(form);
  const email=String(fd.get('email')||'').trim().toLowerCase(),password=String(fd.get('password')||''),passwordConfirm=String(fd.get('passwordConfirm')||''),name=String(fd.get('name')||'').trim(),nickname=String(fd.get('nickname')||'').trim();
  const profile=profileInput(name,nickname);
  if(profile.field)return formError(form,profile.message,form.elements[profile.field]);
  if(password!==passwordConfirm)return formError(form,'Hesla se neshodují.',form.elements.passwordConfirm);
  memberSession.authFlowActive=true;setButtonBusy(button,true,'Zakládám United ID…');
  const attempt=beginAccountAttempt();accountWritePending=true;showAuthStatus({title:'Zakládám tvůj účet.',copy:'Po vytvoření tě automaticky přihlásím.'});
  let createdUser=null;
  try{
    const cred=await attempt.wait(firebase.createUserWithEmailAndPassword(firebase.auth,email,password));
    if(!ownsAttempt(cred.user,attempt))return;
    createdUser=cred.user;memberSession.currentUser=createdUser;form.reset();
    pendingProfiles.set(createdUser,profile.body);
    void trackOnboarding('seen');
    // A slow optional SDK display-name update must not consume the whole
    // account budget. The member API receives the checked form values.
    void firebase.updateProfile(createdUser,{displayName:name}).catch(()=>console.warn('Firebase display name update unavailable'));
    if(currentActor()!==createdUser)return;
    const verification=verifyNewPasswordAccount(firebase,createdUser);
    if(!ownsAttempt(createdUser,attempt))return;
    const restored=await restoreAuthenticatedSession(createdUser,{quiet:false,attempt,registration:profile.body});
    void verification.then(result=>{
      if(!restored||!result.needed||currentActor()!==createdUser||data.profile.id!==createdUser.uid||data.profile.emailVerified)return;
      if(result.requested)memberAccount.watchVerification();
      if(!$('[data-verification-status]').textContent)$('[data-verification-status]').textContent=result.requested
        ?'Žádost o odeslání byla přijata. Zkontroluj i spam.'
        :'Ověřovací zprávu se nepodařilo potvrdit. Můžeš si vyžádat novou.';
      toast(result.requested?'Účet máš. Ověř e-mail odkazem ve zprávě.':'Účet je založený. V nastavení účtu si vyžádej nový ověřovací e-mail.');
    });
  }catch(error){
    if(attempt.active){console.warn('Registration failed',authDiagnostic({error}).code);attempt.finish();formError(form,authError(error))}
    return;
  }finally{
    if(accountAttempt===attempt){
      accountWritePending=false;
      if(!createdUser&&!accountNeedsRetry){
        showAuth();activateAuthTab('register');
        const alert=$('[data-auth-error]',form);
        if(alert.textContent)alert.focus();
      }
      memberSession.authFlowActive=false;setButtonBusy(button,false);
    }
  }
});

const resetDialog=$('#password-reset'),resetForm=$('[data-reset-form]'),resetEmail=resetForm.elements.email;
const resetButton=resetForm.querySelector('button[type=submit]'),resetResult=$('[data-reset-result]');
const resetError=$('[data-reset-error]'),resetDestination=$('[data-reset-address]');
let resetRevision=0;
const pendingResets=new Set();
function clearResetError(){
  resetError.textContent='';
  resetEmail.removeAttribute('aria-invalid');
}
function resetScreen(done){
  resetDialog.setAttribute('aria-labelledby',done?'reset-done':'reset-heading');
  resetDialog.setAttribute('aria-describedby',done?'reset-destination':'reset-explanation');
  resetForm.hidden=done;resetResult.hidden=!done;
  if(!done){clearResetError();resetDestination.textContent=''}
}
function forgetReset(){
  resetRevision++;
  resetForm.reset();resetEmail.value='';resetEmail.readOnly=false;
  setButtonBusy(resetButton,false);
  resetScreen(false);
}
function startReset(event){
  if(memberSession.authFlowActive||accountAttempt?.active||resetDialog.open||$('[data-auth-view]').hidden)return;
  forgetReset();
  resetEmail.value=$('[data-auth-form="login"] input[name=email]').value.trim();
  // Some browsers leave a clicked button unfocused. Give the dialog a return target.
  event.currentTarget.focus({preventScroll:true});
  resetDialog.showModal();
  resetEmail.focus();resetEmail.select();
}
$('[data-password-reset]').addEventListener('click',startReset);
$$('[data-reset-close]').forEach(button=>button.addEventListener('click',()=>resetDialog.close()));
resetDialog.addEventListener('close',()=>{if(!resetDialog.open)forgetReset()});
$('[data-reset-edit]').addEventListener('click',()=>{
  resetScreen(false);
  resetEmail.focus();resetEmail.select();
});
resetEmail.addEventListener('input',clearResetError);
resetForm.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!resetDialog.open||resetForm.hidden||resetButton.disabled)return;
  const email=resetEmail.value.trim().toLowerCase();
  if(!email||!resetEmail.validity.valid||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
    resetError.textContent=email?'Zkontroluj formát e-mailu.':'Zadej e-mail svého účtu.';
    resetEmail.setAttribute('aria-invalid','true');resetEmail.focus();return;
  }
  const firebase=memberSession.firebase;
  if(!firebase||memberSession.authFlowActive||accountAttempt?.active){
    resetError.textContent='Obnova hesla teď není dostupná. Zkus to za chvíli.';return;
  }
  if(pendingResets.has(email)){
    resetError.textContent='Žádost pro tuto adresu už zpracováváme.';return;
  }
  const revision=++resetRevision;
  const active=()=>resetDialog.open&&revision===resetRevision&&!$('[data-auth-view]').hidden;
  clearResetError();pendingResets.add(email);resetEmail.readOnly=true;
  setButtonBusy(resetButton,true,'Odesílám žádost…');
  try{
    firebase.auth.languageCode='cs';
    await firebase.sendPasswordResetEmail(firebase.auth,email);
  }catch(error){
    // Identical completion for unknown and existing addresses.
    if(error?.code!=='auth/user-not-found'){
      if(active())resetError.textContent=error?.code==='auth/too-many-requests'?'Příliš mnoho pokusů. Počkej prosím a zkus to později.'
        :error?.code==='auth/invalid-email'?'Zkontroluj formát e-mailu.'
        :'Přijetí žádosti se nepodařilo potvrdit. Zkontroluj připojení a svoji schránku.';
      return;
    }
  }finally{
    pendingResets.delete(email);
    if(active()){setButtonBusy(resetButton,false);resetEmail.readOnly=false}
  }
  if(!active())return;
  resetDestination.textContent=email;
  resetScreen(true);
  $('#reset-done').focus();
});

$('[data-auth-retry]')?.addEventListener('click',async()=>{
  if(memberSession.authFlowActive||signingOut||accountAttempt?.active)return;
  const user=memberSession.firebase?.auth.currentUser;
  if(authUnavailable||!memberSession.firebase){accountNeedsRetry=false;await memberSession.retry();return}
  if(user){await restoreAuthenticatedSession(user);return}
  // Never fall back to a cached member if Firebase has signed out.
  leaveAccount();
  toast('Výsledek předchozího požadavku ověř přihlášením. Účet znovu nezakládej.');
});

async function logoutMember(){
  if(memberSession.authFlowActive||signingOut)return false;
  if(memberPlanner?.requestClose({restoreFocus:false,restoreScroll:false})===false)return false;
  const firebase=memberSession.firebase;
  const recover=$('[data-auth-switch-account]');
  signingOut=true;
  const wasRecovering=!$('[data-auth-status-view]').hidden;
  if(wasRecovering){setButtonBusy(recover,true,'Odhlašuji…');$('[data-auth-retry]').disabled=true}
  let timer;
  try{
    const signedOut=await performMemberLogout({
      signOut:()=>Promise.race([
        firebase.signOut(firebase.auth),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('logout_timeout')),10000)})
      ]),
      onSuccess:()=>{leaveAccount();toast('Odhlášeno.')},
      onFailure:()=>{
        if(firebase&&!firebase.auth.currentUser){leaveAccount();return}
        toast('Odhlášení se nepodařilo. Tvoje přihlášení zůstalo aktivní. Zkus to znovu.');
      },
    });
    return signedOut;
  }finally{
    clearTimeout(timer);
    signingOut=false;
    if(wasRecovering){setButtonBusy(recover,false);$('[data-auth-retry]').disabled=false}
    const user=firebase?.auth.currentUser;
    if(user&&user!==memberSession.currentUser)void handleUnitedAuthState({status:'authenticated',user});
  }
}
$$('[data-logout]').forEach(button=>button.addEventListener('click',logoutMember));
$('[data-auth-switch-account]').addEventListener('click',logoutMember);

// A frozen document can have missed a sign-out in another tab. Re-read
// persistent auth before showing private data from the back/forward cache.
let recheckOnReturn=false;
window.addEventListener('pagehide',event=>{
  if(!event.persisted || !memberSession.currentUser || memberSession.firebase?.persistence!=='local')return;
  recheckOnReturn=true;
  document.documentElement.style.visibility='hidden';
});
window.addEventListener('pageshow',event=>{
  if(event.persisted && recheckOnReturn)location.reload();
});

const memberGarage=createMemberGarage({
  apiRequest,
  apiRequestForm,
  apiRequestBlob,
  getCurrentUser:()=>memberSession.currentUser,
  getCars:()=>data.cars,
  setCars:cars=>{data.cars=cars},
  refreshClub:()=>memberClub.refresh(),
  renderReservationCarSelect:()=>memberPlanner?.renderCarSelect(),
  renderReservationCarPhoto:()=>memberPlanner?.renderReservationCarPhoto(data.reservation),
  onCarDisplayChanged:()=>{renderProfile();memberPlanner?.renderReservation()},
  onCarSaved:({carId,resumeReservation,resumePlanner})=>{
    renderProfile();memberClub.renderPoints();memberClub.renderAchievements();
    memberPlanner?.handleGarageCarSaved({carId,resumeReservation,resumePlanner});
  },
  renderEditIcon:()=>pictogram('<path d="m4 20 4.2-1 10.4-10.4a2.1 2.1 0 0 0-3-3L5.2 16 4 20Z"/><path d="m13.8 7.4 3 3"/>'),
  formatApiError:apiError,
});
const {bind:bindGarage,getPrivateCarPhotoUrl,hasPrivateCarPhotoUrl,loadCarsFromApi,openCarModal,renderGarage,reset:resetGarage}=memberGarage;
const memberPhotos=createMemberPhotos({apiRequest,apiRequestForm,apiRequestBlob,getCurrentUser:()=>memberSession.currentUser,formatApiError:apiError});
const {bind:bindMemberPhotos,handleLoadError:handleMemberGalleryLoadError,loadMemberGallery,renderMemberGallery,reset:resetMemberPhotos}=memberPhotos;

let memberOverview=null;
const memberClub=createMemberClub({
  apiBaseUrl,
  apiRequest,
  apiRequestForm,
  apiRequestBlob,
  getCurrentUser:()=>memberSession.currentUser,
  getData:()=>data,
  setClub:club=>{data.club=club;memberOverview.refreshOverviewRows()},
  createDefaultClub:()=>defaultData().club,
  renderOverviewPoints:()=>memberOverview.renderPoints(),
  renderFeaturedAchievements:()=>memberOverview.renderFeaturedAchievements(),
  renderAll:()=>renderAll(),
  formatApiError:apiError,
  openSection:id=>memberShell?.openSection(id),
});

memberOverview=createMemberOverview({
  onAddCar:()=>openCarModal(),
  getData:()=>data,
  getMemberSince:()=>memberClub.getMemberSince(),
  getVerified:()=>memberClub.getVerified(),
  getPoints:()=>memberClub.getPoints(),
  formatAmount:formatCzk,
  renderAchievementIcon:achievement=>achievementIcon(achievement.type),
  getMemberIdentity:()=>data.profile?.id||data.profile?.memberCode||'',
  openSection:id=>memberShell?.openSection(id),
});
memberShell=createMemberShell({
  renderApp:()=>renderAll(),
  getData:()=>data,
  getMemberSince:()=>memberClub.getMemberSince(),
  getAttended:()=>memberClub.getAttended(),
  getPrivateCarPhotoUrl,
  isAuthenticated:()=>Boolean(currentActor()&&data.profile.id===currentActor().uid),
  onGarageHeroAction:()=>{if(!data.cars.length){openCarModal();return}requestAnimationFrame(()=>$('[data-primary-car-card]')?.scrollIntoView({behavior:'smooth',block:'center'}))},
  beforePortalAction:()=>memberPlanner?.requestClose({restoreFocus:false,restoreScroll:false})??true,
  onLiveEntry:()=>memberLive?.requestEntry(),
  onSectionChange:invalidateEntryNavigation,
});
const {activateAuthTab,bindMainNavigation,closeMainMenu,memberPortalNavigation,openSection,renderMemberHero,resetAuthForms,setLiveMode,setMode,showApp,showAuth,showAuthStatus}=memberShell;

memberLive=createMemberLive({
  apiBaseUrl,apiRequest,apiRequestForm,apiRequestBlob,openSection,setLiveMode,getPrivateCarPhotoUrl,
  getAccountId:()=>memberSession.currentUser?.uid||'',
  getLiveVisibility:()=>data.profile?.showProgramLive===true,
  getRegistrationCar:()=>{const id=data.reservation?.carId;return data.cars.find(car=>String(car.id)===String(id))||null},
});

memberPlanner=createMemberPlanner({
  apiBaseUrl,
  apiRequest,
  getCurrentUser:()=>memberSession.currentUser,
  getData:()=>data,
  setReservation:reservation=>{data.reservation=reservation},
  renderActionCenter:state=>memberOverview.renderActionCenter(state),
  openSection,
  getPrivateCarPhotoUrl,
  hasPrivateCarPhotoUrl,
  onReservationSaved:()=>renderProfile(),
  formatApiError:apiError,
  plannerDraftKey:portalConfig.plannerDraftKey||'e36UnitedPlannerDraftV19',
  initialHandoffId:memberUrlParams.get('draft')||'',
});

const memberAccount=createMemberAccount({
  getFirebase:()=>memberSession.firebase,
  apiRequest,
  getCurrentUser:()=>memberSession.currentUser,
  getData:()=>data,
  setProfile:profile=>{data.profile=profile;memberOverview.refreshOverviewRows()},
  normalizeMember,
  refreshClub:()=>memberClub.refresh(),
  getMemberSince:()=>memberClub.getMemberSince(),
  renderProfile:()=>renderProfile(),
  renderPoints:()=>memberClub.renderPoints(),
  renderAchievements:()=>memberClub.renderAchievements(),
  formatApiError:apiError,
  getLiveVisibility:()=>data.profile?.showProgramLive===true,
  onLiveVisibilityChange:async enabled=>{const uid=memberSession.currentUser?.uid;if(!uid)return false;if(!enabled&&!memberLive.disableVisibility())return false;const result=await apiRequest('/api/me/live-preference',{method:'PUT',body:{showProgramLive:enabled}});if(memberSession.currentUser?.uid!==uid)return false;if(result?.showProgramLive!==enabled)throw new Error('Nastavení nebylo potvrzeno.');data.profile.showProgramLive=result.showProgramLive;memberLive.render();if(enabled)void memberLive.probe();return true},
});

function renderAll(){renderProfile();memberClub.renderPoints();memberClub.renderAchievements();memberClub.renderMembers();renderGarage();memberClub.renderHistory();memberPlanner.renderReservation();memberClub.renderRewards();renderMemberGallery();memberAccount.render();memberLive?.render();renderMemberDomains();renderMemorySessionNotice()}
function renderProfile(){memberOverview.renderMemberCard();renderMemberHero();memberOverview.refreshOnboarding()}

memberAccount.bind();
memberClub.bind();
bindGarage();
bindMemberPhotos();
memberPlanner.bind();
memberLive.bind();

bindMainNavigation();
memberPlanner.hydratePlannerHandoffFromUrl();
activateAuthTab(accountAuthMode(window.location.search));
initFirebase();
