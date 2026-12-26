import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from '../tests/e2e/fixtures.mjs';
import {memberRuntime} from '../tests/helpers/admin-member-runtime.mjs';
import {getMember,bootstrapMember} from '../worker/domains/members.js';

const sdk='https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
const app=sdk.replace('firebase-auth','firebase-app');
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type'};
const demo='demo-e36-isolated';
const emulator='http://127.0.0.1:9099';
const userA={name:'Izolovaná Alfa',nickname:'Alfa',email:randomUUID()+'@example.test'};
const userB={name:'Izolovaná Beta',nickname:'Beta',email:randomUUID()+'@example.test'};
const testPassword='isolated-firebase-test';

async function setup(page,r){
 const o=await prepareE2ePage(page,{cars:[],verificationHarness:true});
 await page.route('**/firebase-config.js*',route=>route.fulfill({contentType:'text/javascript',body:`
  export const firebaseConfig={apiKey:'local-emulator-only',projectId:'${demo}',appId:'1:000:web:000',authDomain:'localhost'};
  export const portalConfig={apiBaseUrl:'https://api.e36united.cz'};`}));
 await page.route(app,route=>route.continue());
 await page.route(sdk,route=>route.fulfill({headers,contentType:'text/javascript',body:`
   export * from '${sdk}?qa';
   import {getAuth as get,connectAuthEmulator} from '${sdk}?qa';
   const connected=new WeakSet();
   export function getAuth(app){
     const auth=get(app);
     if(!connected.has(auth)){
       connectAuthEmulator(auth,'${emulator}',{disableWarnings:true});
       connected.add(auth);
     }
     return auth;
   }`}));
 // Production Firebase calls are prohibited. The real SDK talks only to
 // localhost, with a demo project and fake config, never to an online IdP.
 await page.route(/https:\/\/[^/]+\.googleapis\.com\//,route=>route.abort());
 await page.route('https://api.e36united.cz/api/me/verification-email',route=>route.request().method()==='OPTIONS'?route.fallback():route.fulfill({headers,json:{ok:true,delivery:'united'}}));
 await page.route(/https:\/\/api\.e36united\.cz\/api\/(me|bootstrap)$/,async route=>{
   const request=route.request();
   if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const idToken=request.headers().authorization?.slice(7);
   const answer=await fetch(emulator+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=local-emulator-only',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken})});
   const account=(await answer.json()).users?.[0];
   if(!account)return route.fulfill({status:401,headers,json:{ok:false}});
   const auth={uid:account.localId,email:account.email,emailVerified:account.emailVerified};
   const result=request.method()==='GET'?await getMember(r.env,auth,'http://127.0.0.1:4173'):await bootstrapMember(new Request(request.url(),{method:'POST',body:request.postDataBuffer()}),r.env,auth,'http://127.0.0.1:4173');
   return route.fulfill({headers,status:result.status,json:await result.json()});
 });
 return o;
}
async function submit(page,mode,who){
 await page.locator('[data-auth-tab='+mode+']').click();
 const f=page.locator('[data-auth-form='+mode+']');
 for(const [key,value] of Object.entries({email:who.email,password:testPassword,...(mode==='register'?{name:who.name,nickname:who.nickname,passwordConfirm:testPassword}:{})}))await f.locator('[name='+key+']').fill(value);
 if(mode==='register')await f.getByRole('checkbox').check();
 await f.locator('button[type=submit]').click();
 await expect(page.locator('[data-app-view]')).toBeVisible();
 await expect(page.locator('[data-member-nickname]')).toHaveText(who.nickname);
}
async function logout(page){
 const close=page.getByRole('button',{name:'Zavřít úvod',exact:true});
 if(await close.isVisible())await close.click();
 if(page.viewportSize().width<=1050){
   await page.locator('.menu-btn').click();
   await page.locator('.united-mobile-menu [data-mobile-section=account]').click();
   await page.locator('.account-logout').click();
 }else await page.locator('.member-sidebar-logout').click();
 await expect(page.locator('[data-auth-form=login]')).toBeVisible();
}
test('real Firebase Auth SDK + local Auth emulator + real member handlers / switch between accounts in two tabs',async({page,context})=>{
 const r=memberRuntime({seed:false});
 const other=await context.newPage();
 try{
   const a=await setup(page,r),b=await setup(other,r);
   await page.goto('/member?mode=register');await submit(page,'register',userA);
   await other.goto('/member?section=garage');await expect(other.locator('[data-member-nickname]')).toHaveText(userA.nickname);
   await logout(page);await expect(other.locator('[data-auth-view]')).toBeVisible();
   await submit(page,'register',userB);
   await expect(other.locator('[data-member-nickname]')).toHaveText(userB.nickname);
   await page.reload();await expect(page.locator('[data-member-nickname]')).toHaveText(userB.nickname);
   await logout(page);await expect(other.locator('[data-auth-view]')).toBeVisible();
   await submit(page,'login',userA);await expect(other.locator('[data-member-nickname]')).toHaveText(userA.nickname);
   expect(r.db.prepare('select name,nickname from members order by nickname').all()).toEqual([userA,userB].map(({name,nickname})=>({name,nickname})));
   expectNoUnexpectedClientErrors(a);expectNoUnexpectedClientErrors(b);
 }finally{await other.close();await page.close();r.db.close()}
});
