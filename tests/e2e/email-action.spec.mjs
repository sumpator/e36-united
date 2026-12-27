import {test,expect} from '@playwright/test';

async function setup(page,who,{operation='VERIFY_EMAIL',theme='light',sync=true}={}) {
  await page.addInitScript(theme=>localStorage.setItem('e36UnitedAppearance',theme),theme);
  const external=[];
  page.on('request',req=>{
    if(!req.isNavigationRequest()) external.push([req.url(),req.headers().referer]);
  });
  const app='export const getApps=()=>[], initializeApp=()=>({});';
  const auth=`
    const user={email:'${who}@example.invalid',uid:'u',getIdToken:async force=>force?'fresh':'stale'};
    const auth={currentUser:${who==='anon'?'null':'user'},authStateReady:async()=>{}};
    export const getAuth=()=>auth;
    export function onAuthStateChanged(_,cb){ queueMicrotask(()=>cb(auth.currentUser));return ()=>{} }
    window.applied=0;
    export async function checkActionCode(_,code){
      if(code!=='test-code')throw {code:'auth/expired-action-code'};
      return {operation:'${operation}',data:{email:'test@example.invalid'}};
    }
    export async function applyActionCode(){window.applied++}
    export async function reload(u){u.emailVerified=true}
  `;
  await page.route('https://www.gstatic.com/**',r=>r.fulfill({contentType:'text/javascript',
    headers:{'Access-Control-Allow-Origin':'*'},body:r.request().url().endsWith('firebase-app.js')?app:auth}));
  const calls=[];
  await page.route('https://api.e36united.cz/**',async r=>{
    if (r.request().method()==='GET')calls.push([r.request().url(),r.request().headers().authorization]);
    return r.fulfill({headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization'},
      json:{member:{id:'u',email:'test@example.invalid',emailVerified:sync}}});
  });
  return {calls,external};
}

test('matching member verifies on opening, link disappears and the profile is synchronized',async({page})=>{
  const {calls,external}=await setup(page,'test');
  await page.goto('/overeni?mode=verifyEmail&oobCode=test-code&continueUrl=https://example.invalid');
  await expect(page.getByRole('heading')).toHaveText('E-mail je ověřený');
  await expect(page.locator('#message')).toContainText('V profilu už');
  expect(await page.evaluate(()=>window.applied)).toEqual(1);
  expect(calls).toEqual([['https://api.e36united.cz/api/me','Bearer fresh']]);
  expect(JSON.stringify(external)).not.toContain('test-code');
  await expect(page).toHaveURL(/\/overeni$/);
});
for (const who of ['anon','other']) {
  test(who+' waits for a deliberate click, never reads or changes a different member profile',async({page})=>{
    const {calls}=await setup(page,who,{theme:'dark'});
    await page.goto('/overeni#mode=verifyEmail&oobCode=test-code');
    const button=page.getByRole('button',{name:'Ověřit e-mail'});
    await expect(button).toBeVisible();
    expect(await page.evaluate(()=>window.applied)).toEqual(0);
    await expect(page.locator('body')).not.toContainText('example.invalid');
    await button.click();
    await expect(page.getByRole('heading')).toHaveText('E-mail je ověřený');
    expect(await page.evaluate(()=>window.applied)).toEqual(1);
    expect(calls).toEqual([]);
  });
}
test('expired link never displays success and offers settings',async({page})=>{
  await setup(page,'test');
  await page.goto('/overeni?mode=verifyEmail&oobCode=expired-test');
  await expect(page.getByRole('heading')).toHaveText('Odkaz už neplatí');
  await expect(page.getByRole('link')).toHaveAttribute('href','/member?section=account&mode=login');
  expect(await page.evaluate(()=>window.applied)).toEqual(0);
});

test('opening another mail in the same tab discards the previous success and code',async({page})=>{
  await setup(page,'test');
  await page.goto('/overeni#mode=verifyEmail&oobCode=test-code');
  await expect(page.getByRole('heading')).toHaveText('E-mail je ověřený');
  await page.goto('/overeni#mode=verifyEmail&oobCode=expired-test');
  await expect(page.getByRole('heading')).toHaveText('Odkaz už neplatí');
  await expect(page).toHaveURL(/\/overeni$/);
  expect(await page.evaluate(()=>window.applied)).toEqual(0);
});
test('successful verification with a stale profile does not prompt a second verification',async({page})=>{
  await setup(page,'test',{sync:false});
  await page.goto('/overeni?mode=verifyEmail&oobCode=test-code');
  await expect(page.locator('#message')).toContainText('Profil se ještě aktualizuje');
  expect(await page.evaluate(()=>window.applied)).toEqual(1);
});

test('United acceptance and ambiguous delivery both prevent a duplicate Firebase send',async({page})=>{
  const sends=[];
  await page.route('https://api.e36united.cz/api/me/verification-email',async r=>{
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'POST'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    sends.push([r.request().method(),r.request().headers().authorization,r.request().postData()]);
    return sends.length===1 ? r.fulfill({headers,json:{ok:true,delivery:'united'}}) : r.abort();
  });
  await page.goto('/overeni');
  const results=await page.evaluate(async()=>{
    const {resendVerification}=await import('/member/registration-verification.js?v=20261222-action1');
    const user={uid:'u',getIdToken:async()=>'fixture'};
    let sdkSends=0;
    const sdk={auth:{currentUser:user},sendEmailVerification:async()=>sdkSends++};
    const first=await resendVerification(sdk,user,{now:100000});
    const second=await resendVerification(sdk,user,{now:161000}).catch(()=>'unknown');
    const third=await resendVerification(sdk,user,{now:162000});
    return [first.requested,second,third.retryAfter,sdkSends];
  });
  expect(results).toEqual([true,'unknown',59,0]);
  expect(sends).toEqual(Array(2).fill(['POST','Bearer fixture',null]));
});

test('arrival invitation uses the same verification, with an explicit destination and no extra send',async({page})=>{
  const sends=[];
  await page.route('https://api.e36united.cz/api/me/verification-email',async r=>{
    const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'POST'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
    sends.push([r.request().method(),r.request().postData()]);
    return r.fulfill({headers,json:{ok:true,delivery:'united'}});
  });
  await page.goto('/overeni');
  await page.evaluate(async()=>{
    const {showArrivalInvitation}=await import('/member/arrival-invite.js');
    const user={email:'driver@example.invalid',emailVerified:false,uid:'invite',getIdToken:async()=>'fixture'};
    history.replaceState(null,'','#arrival-invite=example-only');
    await showArrivalInvitation({user,firebase:{auth:{currentUser:user}}});
  });
  const dialog=page.locator('[data-arrival-invite]');
  await expect(dialog).toContainText('driver@example.invalid');
  expect(sends).toHaveLength(0);
  await dialog.locator('[data-invite-action]').click();
  await expect(dialog.getByRole('status')).toContainText('driver@example.invalid');
  await dialog.locator('[data-invite-action]').click();
  await expect(dialog.getByRole('status')).toContainText('Další zprávu');
  expect(sends).toEqual([['POST',null]]);
});
