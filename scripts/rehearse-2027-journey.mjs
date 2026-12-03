// Called by the offline D1 rehearsal. Only the local Auth emulator receives requests.
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {memberRuntime} from '../tests/helpers/admin-member-runtime.mjs';
import {exercise2027} from '../tests/helpers/united-2027-journey.mjs';
import {paymentQrSvg} from '../member/modules/planner/payments.js';
import {verifyNewPasswordAccount} from '../member/registration-verification.js';

const base='http://127.0.0.1:19147';
const endpoint=base+'/identitytoolkit.googleapis.com/v1/accounts:';
const email='rehearsal-'+crypto.randomUUID()+'@example.invalid',password=crypto.randomUUID();
async function action(method,body){
 const response=await fetch(endpoint+method+'?key=demo',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal(response.status,200,'Local Auth emulator '+method);return response.json();
}
const schema=readFileSync(0,'utf8'),runtime=memberRuntime({schema:'PRAGMA foreign_keys=OFF;'+schema+';PRAGMA foreign_keys=ON;',seed:false});
const owner=runtime.db.prepare("select id from members where role='admin' and status='active'").get().id;
const signup=await action('signUp',{email,password,returnSecureToken:true});
let captured;
try{
 await exercise2027(runtime,{uid:signup.localId,email,emailVerified:false},owner,async user=>{
   const result=await verifyNewPasswordAccount({sendEmailVerification:()=>action('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:signup.idToken})},{emailVerified:false,providerData:[{providerId:'password'}]});
   assert.equal(result.requested,true);
   const inbox=await(await fetch(base+'/emulator/v1/projects/demo-united-2027/oobCodes')).json();
   const message=inbox.oobCodes.find(item=>item.email===email&&item.requestType==='VERIFY_EMAIL');
   assert.ok(message?.oobLink);await action('update',{oobCode:new URL(message.oobLink).searchParams.get('oobCode')});
   const signed=await action('signInWithPassword',{email,password,returnSecureToken:true});
   const account=(await action('lookup',{idToken:signed.idToken})).users[0];
   assert.equal(account.emailVerified,true);assert.equal(account.localId,user.uid);return {...user,emailVerified:account.emailVerified};
 },async payment=>{
   const browser=await chromium.launch();
   try{
     const page=await browser.newPage();await page.setContent('<main style="width:360px">'+paymentQrSvg(payment.spayd)+'</main>');
     captured={png:(await page.locator('svg').screenshot()).toString('base64'),vs:payment.variableSymbol};
   }finally{await browser.close()}
 });
 process.stdout.write(JSON.stringify(captured));
}finally{runtime.db.close()}
