import {test, expect} from '@playwright/test';
import {prepareE2ePage, expectNoUnexpectedClientErrors, MEMBER_SESSION_KEY} from './fixtures.mjs';
import {memberRuntime} from '../helpers/admin-member-runtime.mjs';
import {bootstrapMember, getMember} from '../../worker/domains/members.js';

const sdk='https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
const api='https://api.e36united.cz/api/';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type'};
const first={id:'m',name:'Same Name',email:'member@example.invalid'};
const second={id:'new-b',name:'Druhý Řidič',email:'second@example.invalid',emailVerified:false};
const form=(page,mode)=>page.locator('[data-auth-form='+mode+']');
const app=page=>page.locator('[data-app-view]');
const retry=page=>page.locator('[data-auth-retry]');
const change=page=>page.locator('[data-auth-switch-account]');
const password='isolated-password';
async function submit(page,mode,account=second,nickname='Nový'){
  const target=form(page,mode);
  await page.locator('[data-auth-tab='+mode+']').click();
  await target.locator('[name=email]').fill(account.email);
  await target.locator('[name=password]').fill(password);
  if(mode==='register'){
    await target.locator('[name=name]').fill(account.name);
    await target.locator('[name=nickname]').fill(nickname);
    await target.locator('[name=passwordConfirm]').fill(password);
    await target.getByRole('checkbox').check();
  }
  await target.locator('[type=submit]').click();
}
async function logout(page){
  await expect(app(page)).toBeVisible();
  const close=page.getByRole('button',{name:'Zavřít úvod',exact:true});
  if(await close.isVisible())await close.click();
  if(page.viewportSize().width<=1050){
    await page.locator('.menu-btn').click();
    await page.locator('.united-mobile-menu [data-mobile-section=account]').click();
    await page.locator('.account-logout').click();
  }else await page.locator('.member-sidebar-logout').click();
  await expect(form(page,'login')).toBeVisible();
  await expect(app(page)).toBeHidden();
}

// Isolated identities and the production profile handlers + schema. Only the
// Firebase adapter and unrelated services are stubbed. No external writes.
async function profiles(page,{authenticated=true,initial=first,memory=false}={}){
  const obs=await prepareE2ePage(page,{authenticated,member:{...initial,emailVerified:false},cars:[],verificationHarness:true,authMemoryOnly:memory});
  const r=memberRuntime(),writes=[];
  let current=initial;
  await page.route(/https:\/\/api\.e36united\.cz\/api\/(me|bootstrap)$/,async route=>{
    const q=route.request(),url=new URL(q.url());
    if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
    const auth={uid:current.id,email:current.email,emailVerified:false};
    if(q.method()==='POST')writes.push({uid:auth.uid,...q.postDataJSON()});
    const response=url.pathname==='/api/me'?await getMember(r.env,auth,url.origin):
      await bootstrapMember(new Request(q.url(),{method:'POST',body:q.postDataBuffer()}),r.env,auth,url.origin);
    return route.fulfill({status:response.status,headers,json:await response.json()});
  });
  return {obs,writes,db:r.db,async use(member){current=member;await obs.switchMember(member)},async close(){await page.close();r.db.close()}};
}

for(const width of [1440,390])test('A logs out, B registers, refreshes, logs out, A returns at '+width,async({page})=>{
  await page.setViewportSize({width,height:844});
  const c=await profiles(page);
  try{
    await page.goto('/member?section=account');
    await expect(page.locator('[data-account-member-code]')).toHaveText('EU-MEMBER');
    await logout(page);
    await c.use(second);
    await submit(page,'register');
    await expect(page.locator('[data-member-panel=overview]')).toBeVisible();
    await expect(page.locator('[data-member-nickname]')).toHaveText('Nový');
    expect(c.writes).toEqual([{uid:second.id,name:second.name,nickname:'Nový'}]);
    await expect.poll(()=>page.evaluate(()=>window.__verificationSends)).toBe(1);
    await page.reload();
    await expect(page.locator('[data-member-nickname]')).toHaveText('Nový');
    await logout(page);
    await c.use(first);await submit(page,'login',first);
    await expect(page.locator('[data-member-nickname]')).toHaveText('First');
    expect(c.writes).toHaveLength(1);
    expect(c.db.prepare("SELECT name,nickname FROM members WHERE id='m'").get()).toMatchObject({name:'Same Name',nickname:'First'});
    expectNoUnexpectedClientErrors(c.obs);
  }finally{await c.close()}
});

test('invalid registration input cannot create a Firebase-only account',async({page})=>{
  const c=await profiles(page,{authenticated:false,initial:{...second,name:'A'}});
  try{
    await page.goto('/member?mode=register');
    await submit(page,'register',{...second,name:' A '});
    await expect(form(page,'register')).toBeVisible();
    await expect(form(page,'register').locator('[name=name]')).toBeFocused();
    expect(await page.evaluate(key=>localStorage.getItem(key),MEMBER_SESSION_KEY)).toBe('false');
    expect(c.writes).toEqual([]);
    await submit(page,'register',second,'x'.repeat(41));
    await expect(form(page,'register').locator('[name=nickname]')).toBeFocused();
    expect(c.writes).toEqual([]);
    await submit(page,'register');
    await expect(app(page)).toBeVisible();
    expect(c.writes).toEqual([{uid:second.id,name:second.name,nickname:'Nový'}]);
    expectNoUnexpectedClientErrors(c.obs);
  }finally{await c.close()}
});

test('previously created Firebase-only identity recovers even with a one-letter display name and local part',async({page})=>{
  const c=await profiles(page,{initial:{...second,name:'A',email:'a@example.invalid'}});
  try{
    await page.goto('/member?section=garage');
    await expect(page.locator('[data-member-panel=garage]')).toBeVisible();
    expect(c.writes).toHaveLength(1);
    expect(c.db.prepare("SELECT count(*) n FROM members WHERE id='new-b'").get().n).toBe(1);
    await page.reload();await expect(app(page)).toBeVisible();
    expect(c.writes).toHaveLength(1);
    expectNoUnexpectedClientErrors(c.obs);
  }finally{await c.close()}
});

test('sign-out during interactive login supersedes even a successful profile response',async({page})=>{
  const obs=await prepareE2ePage(page);
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  await page.route(api+'me',async route=>{
    if(route.request().method()==='OPTIONS')return route.fallback();
    started.resolve();await release.promise;return route.fallback();
  });
  try{
    await page.goto('/member?mode=login');
    await submit(page,'login',first);
    await started.promise;
    await page.evaluate(async url=>{const m=await import(url);await m.signOut(m.getAuth())},sdk);
    const response=page.waitForResponse(r=>r.url()===api+'me'&&r.request().method()==='GET');
    release.resolve();await (await response).finished();
    await expect(form(page,'login')).toBeVisible();
    await expect(app(page)).toBeHidden();
    expect(obs.requests).not.toContain('GET /api/cars');
    expectNoUnexpectedClientErrors(obs);
  }finally{release.resolve()}
});

function expectControlledFailure(obs,code){
  const messages=obs.consoleErrors.filter(e=>e.text.startsWith('Unable to restore member session'));
  expect(messages).toHaveLength(1);
  expect(messages[0].text).toContain(code);
  expectNoUnexpectedClientErrors({...obs,consoleErrors:obs.consoleErrors.filter(e=>
    !messages.includes(e)&&!(e.url===api+'me'&&e.text.includes('500')))});
}

for(const memory of [false,true])test('failed signup profile leaves a working way to another account, memory='+memory,async({page},info)=>{
  const c=await profiles(page,{authenticated:false,initial:second,memory});
  let failed=true;
  await page.route(api+'bootstrap',route=>failed&&route.request().method()==='POST'
    ?route.fulfill({headers,status:500,json:{error:'isolated_failure'}}):route.fallback());
  try{
    await page.goto('/member?mode=register&section=garage&order=stale');
    await submit(page,'register');
    await expect(change(page)).toBeVisible();
    await expect(retry(page)).toBeEnabled();
    await expect(app(page)).toBeHidden();
    await expect(page.locator('.member-auth-spinner')).toBeHidden();
    await expect(page.locator('[data-auth-reference]')).toContainText('ZALOŽENÍ-500');
    await expect(page.locator('[data-auth-status-view]')).not.toContainText(second.email);
    expect(await page.evaluate(async url=>{const m=await import(url);return m.getAuth().currentUser.uid},sdk)).toBe(second.id);
    for(const theme of ['light','dark']){
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      for(const width of [1440,360]){
        await page.setViewportSize({width,height:800});
        await expect(change(page)).toBeInViewport();
        await expect(retry(page)).toBeInViewport();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
        if(!memory)await page.screenshot({path:info.outputPath('recovery-'+theme+'-'+width+'.png')});
      }
    }
    await change(page).click();
    await expect(form(page,'login')).toBeVisible();
    expect(new URL(page.url()).search).toBe('?mode=login');
    expect(await page.evaluate(async url=>{const m=await import(url);return m.getAuth().currentUser},sdk)).toBeNull();
    for(const input of await page.locator('[data-auth-form] input:not([type=checkbox])').all())await expect(input).toHaveValue('');
    await c.use(first);failed=false;
    await submit(page,'login',first);
    await expect(page.locator('[data-member-nickname]')).toHaveText('First');
    await expect(page.locator('[data-member-panel=overview]')).toBeVisible();
    expect(c.writes).toEqual([]);
    expectControlledFailure({...c.obs,consoleErrors:c.obs.consoleErrors.filter(e=>!(e.url===api+'bootstrap'&&e.text.includes('500')))},'ZALOŽENÍ-500');
  }finally{await c.close()}
});

for(const [kind,payload,code] of [
  ['empty response',{},'PROFIL-DATA'],
  ['wrong profile',{member:{id:'another-user',status:'active'}},'PROFIL-ID'],
  ['unconfirmed missing profile',{profileExists:false},'PROFIL-DATA'],
  ['unrecognized membership',{member:{id:'e2e-member-001',status:'restricted'}},'PROFIL-STAV']
])test(kind+' stays closed until a confirmed read, without profile writes',async({page})=>{
  const obs=await prepareE2ePage(page,{authenticated:true});
  let valid=false;
  await page.route(api+'me',route=>valid||route.request().method()==='OPTIONS'?route.fallback():route.fulfill({headers,json:payload}));
  await page.goto('/member?section=garage');
  await expect(page.locator('[data-auth-reference]')).toContainText(code);
  await expect(app(page)).toBeHidden();
  await expect(change(page)).toBeEnabled();
  expect(obs.requests).not.toContain('GET /api/cars');
  valid=true;await retry(page).click();
  await expect(page.locator('[data-member-panel=garage]')).toBeVisible();
  expect(obs.profileWrites).toEqual([]);
  expectControlledFailure(obs,code);
});

test('a lost bootstrap response reads back the committed profile without a duplicate write',async({page})=>{
  const c=await profiles(page,{authenticated:false,initial:second});
  try{
    await page.addInitScript(()=>{
      const request=window.fetch;
      window.fetch=async (url,options)=>{
        const result=await request(url,options);
        if(String(url).endsWith('/api/bootstrap')&&result.ok)throw new TypeError('isolated reply lost');
        return result;
      };
    });
    await page.goto('/member?mode=register&section=garage');
    await submit(page,'register');
    await expect(page.locator('[data-member-panel=garage]')).toBeVisible();
    await expect(page.locator('[data-member-nickname]')).toHaveText('Nový');
    expect(c.writes).toHaveLength(1);
    expectNoUnexpectedClientErrors(c.obs);
  }finally{await c.close()}
});

test('external logout closes an unsaved car and clears private inputs',async({page,context})=>{
  const a=await prepareE2ePage(page,{authenticated:true});
  await page.goto('/member?section=garage');await page.locator('[data-edit-car]').first().click();
  await expect(page.locator('[data-car-modal]')).toBeVisible();
  const other=await context.newPage(),b=await prepareE2ePage(other);
  await other.goto('/member?section=garage');await logout(other);
  await expect(form(page,'login')).toBeVisible();
  await expect(page.locator('[data-car-modal]')).toBeHidden();
  await expect(page.locator('[data-car-form] [name=nickname]')).toHaveValue('');
  await expect(app(page)).toBeHidden();
  expect(a.carWrites).toEqual([]);
  expectNoUnexpectedClientErrors(a);expectNoUnexpectedClientErrors(b);
});

test('cache restoration checks persistent auth before showing a previously visible account',async({page})=>{
  const obs=await prepareE2ePage(page,{authenticated:true});
  await page.goto('/member?section=garage');
  await expect(page.locator('[data-member-panel=garage]')).toBeVisible();
  const reload=page.waitForEvent('framenavigated',frame=>frame===page.mainFrame());
  await page.evaluate(key=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    if(getComputedStyle(document.documentElement).visibility!=='hidden')throw Error('cache did not hide account');
    localStorage.setItem(key,'false');
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  },MEMBER_SESSION_KEY);
  await reload;
  await expect(form(page,'login')).toBeVisible();
  await expect(app(page)).toBeHidden();
  expectNoUnexpectedClientErrors(obs);
});

test('a sign-out from a second tab during registration discards the late save and never opens B',async({page,context})=>{
  const c=await profiles(page,{authenticated:false,initial:second});
  const started=Promise.withResolvers(),release=Promise.withResolvers();
  await page.route(api+'bootstrap',async route=>{
    if(route.request().method()==='OPTIONS')return route.fallback();
    started.resolve();await release.promise;return route.fallback();
  });
  const other=await context.newPage();
  const b=await prepareE2ePage(other,{member:second});
  try{
    await page.goto('/member?mode=register');await submit(page,'register');await started.promise;
    await other.goto('/member?section=garage');await logout(other);
    await expect(form(page,'login')).toBeVisible();
    const response=page.waitForResponse(r=>r.url()===api+'bootstrap'&&r.request().method()==='POST');
    release.resolve();await (await response).finished();
    await expect(form(page,'login')).toBeVisible();
    await expect(app(page)).toBeHidden();
    expect(c.obs.requests).not.toContain('GET /api/cars');
    expect(c.writes).toHaveLength(1);
    expectNoUnexpectedClientErrors(c.obs);expectNoUnexpectedClientErrors(b);
  }finally{release.resolve();await c.close()}
});

const sdkStub=extra=>({
  contentType:'text/javascript',
  body:`
    const user={uid:'e2e-member-001',email:'second@example.invalid',emailVerified:true,getIdToken:async()=> 'isolated'};
    const auth={currentUser:null,async authStateReady(){}};
    let notify,first=true;
    export function getAuth(){return auth}
    export function onAuthStateChanged(a,callback){notify=callback;queueMicrotask(()=>callback(a.currentUser));return ()=>{}}
  `+extra
});
test('failed logout stays closed and retry never falls back to a stale session',async({page})=>{
  const obs=await prepareE2ePage(page,{authenticated:true});
  await page.route(sdk,route=>route.fulfill(sdkStub(`
    auth.currentUser=user;
    export async function signOut(){
      if(first){first=false;throw new Error('isolated logout failure')}
      auth.currentUser=null;notify(null);
    }
  `)));
  await page.route(api+'me',route=>route.request().method()==='OPTIONS'?route.fallback():route.fulfill({headers,json:{}}));
  await page.goto('/member?section=garage');await change(page).click();
  await expect(page.locator('[data-toast]')).toContainText('Odhlášení se nepodařilo');
  await expect(form(page,'login')).toBeHidden();await expect(app(page)).toBeHidden();
  await expect(retry(page)).toBeEnabled();await expect(change(page)).toBeEnabled();
  await change(page).click();await expect(form(page,'login')).toBeVisible();
  expectControlledFailure(obs,'PROFIL-DATA');
});

test('existing address, wrong password, reset and successful sign-in do not create a second profile',async({page})=>{
  const obs=await prepareE2ePage(page,{member:{email:second.email}});
  await page.route(sdk,route=>route.fulfill(sdkStub(`
    export async function createUserWithEmailAndPassword(){throw {code:'auth/email-already-in-use'}}
    export async function sendPasswordResetEmail(auth,email){window.__resetAddress=email}
    export async function signInWithEmailAndPassword(auth,email,password){
      if(password!=='recovered-password')throw {code:'auth/invalid-credential'};
      auth.currentUser=user;notify(user);return {user};
    }
  `)));
  await page.goto('/member?mode=register');await submit(page,'register');
  await expect(form(page,'register').getByRole('alert')).toContainText('Tento e-mail už United ID má.');
  await submit(page,'login');
  await expect(form(page,'login').getByRole('alert')).toContainText('E-mail nebo heslo nesedí.');
  await page.locator('[data-password-reset]').click();
  const dialog=page.locator('#password-reset');
  await expect(dialog.locator('input')).toHaveValue(second.email);
  expect(await page.evaluate(()=>window.__resetAddress)).toBeUndefined();
  await dialog.locator('[type=submit]').click();
  await expect(dialog.locator('[data-reset-result]')).toContainText(second.email);
  await dialog.getByRole('button',{name:'Zpět k přihlášení'}).click();
  expect(await page.evaluate(()=>window.__resetAddress)).toBe(second.email);
  const login=form(page,'login');await login.locator('[name=password]').fill('recovered-password');
  await login.locator('[type=submit]').click();await expect(app(page)).toBeVisible();
  expect(obs.profileWrites).toEqual([]);expectNoUnexpectedClientErrors(obs);
});

for(const [width,theme] of [[1440,'light'],[375,'dark']])test('reset needs explicit confirmation, shows the address and accepts corrections '+width,async({page})=>{
  await page.setViewportSize({width,height:720});
  const obs=await prepareE2ePage(page);
  await page.addInitScript(theme=>localStorage.setItem('e36UnitedAppearance',theme),theme);
  await page.route(sdk,route=>route.fulfill(sdkStub(`
    window.__resets=[];
    export async function sendPasswordResetEmail(auth,email){
      window.__resets.push([email,auth.languageCode]);
      if(email.startsWith('missing'))throw {code:'auth/user-not-found'};
      if(email.startsWith('error'))throw {code:'auth/network-request-failed'};
      if(email.startsWith('wait'))return new Promise(resolve=>window.releaseReset=resolve);
    }
  `)));
  await page.goto('/member?mode=login&section=garage');
  const open=page.locator('[data-password-reset]'),dialog=page.locator('#password-reset');
  const address=dialog.locator('input'),send=dialog.locator('[type=submit]'),result=dialog.locator('[data-reset-result]');
  const requests=()=>page.evaluate(()=>window.__resets);
  // A pointer need not focus a button before activation. Escape must still return to it.
  if(width===375)await open.evaluate(button=>button.addEventListener('mousedown',e=>e.preventDefault(),{once:true}));
  await open.click();
  await expect(address).toBeFocused();await expect(address).toHaveValue('');
  await send.click();await expect(dialog.getByRole('alert')).toContainText('Zadej');
  await address.fill('bad@');await address.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('formát');
  expect(await requests()).toEqual([]);
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(open).toBeFocused();
  const login=form(page,'login');
  await login.locator('[name=email]').fill(first.email);
  await login.locator('[name=password]').fill(password);
  await open.click();await expect(address).toHaveValue(first.email);
  expect(await requests()).toEqual([]);
  await address.fill('error@example.invalid');await send.click();
  await expect(dialog.getByRole('alert')).toContainText('nepodařilo');
  await expect(result).toBeHidden();await expect(send).toBeEnabled();
  await address.fill('wait@example.invalid');await address.press('Enter');
  await expect(send).toBeDisabled();await expect(address).not.toBeEditable();
  await page.keyboard.press('Escape');await open.click();await expect(address).toHaveValue(first.email);
  await page.evaluate(()=>window.releaseReset());
  await expect(result).toBeHidden();
  await address.fill('MISSING@example.invalid');await send.click();
  await expect(result).toBeVisible();await expect(result).toContainText('Pokud účet existuje');
  await expect(dialog.locator('strong')).toHaveText('missing@example.invalid');
  await dialog.locator('[data-reset-edit]').click();
  await expect(address).toBeFocused();await address.fill(second.email);await send.click();
  await expect(result).toContainText(second.email);
  await expect(dialog.locator('strong')).toHaveText(second.email);
  expect(await requests()).toEqual(['error@example.invalid','wait@example.invalid','missing@example.invalid',second.email].map(e=>[e,'cs']));
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await result.getByRole('button',{name:'Zpět k přihlášení'}).click();
  await expect(dialog).toBeHidden();
  await expect(login.locator('[name=email]')).toHaveValue(first.email);
  await expect(login.locator('[name=password]')).toHaveValue(password);
  await expect(page).toHaveURL(/section=garage/);
  expect(obs.profileWrites).toEqual([]);expectNoUnexpectedClientErrors(obs);
});

test.describe('touch device',()=>{
  test.use({hasTouch:true,viewport:{width:375,height:667}});
  test('retry after denied storage and a failed profile, then logout on a small touch screen',async({page})=>{
    const obs=await prepareE2ePage(page,{authMemoryOnly:true});
    await page.addInitScript(()=>{
      for(const key of ['localStorage','sessionStorage'])Object.defineProperty(window,key,{get(){throw new DOMException('Denied','SecurityError')}});
    });
    let failed=true;
    await page.route(api+'me',route=>!failed||route.request().method()==='OPTIONS'?route.fallback():route.fulfill({headers,json:{ok:false}}));
    await page.goto('/member?mode=login&section=garage');
    await submit(page,'login');
    await expect(change(page)).toBeVisible();failed=false;
    await retry(page).tap();await expect(page.locator('[data-member-panel=garage]')).toBeVisible();
    await expect(page.locator('[data-memory-session-notice]')).toBeVisible();
    await logout(page);
    expectControlledFailure(obs,'PROFIL-DATA');
  });
});

for(const blocked of [false,true])test('late missing profile in another tab preserves signup nickname, locks denied='+blocked,async({page,context})=>{
  const r=memberRuntime({seed:false}),writes=[];
  const other=await context.newPage();
  const readStarted=Promise.withResolvers(),saved=Promise.withResolvers();
  const auth={uid:second.id,email:second.email,emailVerified:false};
  try{
    for(const tab of [page,other]){
      if(blocked)await tab.addInitScript(()=>Object.defineProperty(navigator,'locks',{get(){throw new DOMException('Denied','SecurityError')}}));
      await prepareE2ePage(tab,{authenticated:false,member:second,cars:[]});
      await tab.route(/https:\/\/api\.e36united\.cz\/api\/(me|bootstrap)$/,async route=>{
        const q=route.request(),url=new URL(q.url());
        if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
        let response;
        if(q.method()==='GET'){
          response=await getMember(r.env,auth,url.origin);
          if(tab===other){readStarted.resolve();await saved.promise}
        }else{
          if(tab===page)await readStarted.promise;
          writes.push({tab:tab===page?'signup':'other',...q.postDataJSON()});
          response=await bootstrapMember(new Request(q.url(),{method:'POST',body:q.postDataBuffer()}),r.env,auth,url.origin);
          if(tab===page)saved.resolve();
        }
        return route.fulfill({status:response.status,headers,json:await response.json()});
      });
      await tab.goto('/member?mode=register');await expect(form(tab,'register')).toBeVisible();
    }
    await submit(page,'register');
    for(const tab of [page,other])await expect(app(tab)).toBeVisible();
    expect(writes).toEqual([{tab:'signup',name:second.name,nickname:'Nový'}]);
    expect(r.db.prepare('select nickname from members').get().nickname).toBe('Nový');
    for(const tab of [page,other])await expect(tab.locator('[data-member-nickname]')).toHaveText('Nový');
  }finally{readStarted.resolve();saved.resolve();await other.close();await page.close();r.db.close()}
});

test('successful signup survives a brief token outage after the profile was saved',async({page})=>{
  const c=await profiles(page,{authenticated:false,initial:second});
  try{
    await page.route(sdk,route=>route.fulfill(sdkStub(`
      user.uid='new-b';
      user.getIdToken=async()=>{
        if(window.remainingFailures>0){
          window.remainingFailures--;
          throw Object.assign(new Error('isolated outage'),{code:'auth/network-request-failed'});
        }
        return 'isolated';
      };
      export async function createUserWithEmailAndPassword(){auth.currentUser=user;notify(user);return {user}}
      export async function updateProfile(){}
    `)));
    await page.addInitScript(()=>{
      const request=window.fetch;
      window.fetch=async (url,options)=>{
        const result=await request(url,options);
        if(String(url).endsWith('/api/bootstrap')&&result.ok)window.remainingFailures=2;
        return result;
      };
    });
    let redundantReads=0;
    page.on('request',req=>{if(req.url()===api+'me'&&req.method()==='GET')redundantReads++});
    await page.goto('/member?mode=register');
    await submit(page,'register');
    await expect(page.locator('[data-member-panel=overview]')).toBeVisible();
    await expect(page.locator('[data-member-nickname]')).toHaveText('Nový');
    expect(await page.evaluate(()=>window.remainingFailures)).toBe(0);
    expect(redundantReads).toBe(0);
    expect(c.writes).toEqual([{uid:second.id,name:second.name,nickname:'Nový'}]);
    expectNoUnexpectedClientErrors(c.obs);
  }finally{await c.close()}
});

for(const same of [true,false])test('external sign-in resumes only the same member panel, same='+same,async({page})=>{
  const c=await profiles(page);
  try{
    await page.setViewportSize({width:390,height:740});
    await page.goto('/member?section=payments&payment=old&order=old');
    await expect(page.locator('[data-member-panel=payments]')).toBeVisible();
    await page.evaluate(async url=>{const m=await import(url);await m.signOut(m.getAuth())},sdk);
    await expect(form(page,'login')).toBeVisible();
    expect(new URL(page.url()).search).toBe('?mode=login');
    if(!same)await c.use(second);
    await page.evaluate(async url=>{const m=await import(url);await m.signInWithEmailAndPassword(m.getAuth())},sdk);
    const section=same?'payments':'overview';
    await expect(page.locator('[data-member-panel='+section+']')).toBeVisible();
    expect(new URL(page.url()).search).toBe('?section='+section);
    await expect(page.locator('[data-member-nickname]')).toHaveText(same?'First':'Druhý');
    expectNoUnexpectedClientErrors(c.obs);
  }finally{await c.close()}
});
