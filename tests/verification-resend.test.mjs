import test from 'node:test';
import assert from 'node:assert/strict';
import {resendVerification} from '../member/registration-verification.js';
test('verification resend shares in-flight request, persists cooldown and handles provider throttling',async()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},user={uid:'a',emailVerified:false};
 let release,calls=0;const firebase={sendEmailVerification:()=>{calls++;return new Promise(r=>release=r)}};
 const a=resendVerification(firebase,user,{storage,now:100000}),b=resendVerification(firebase,user,{storage,now:100000});
 assert.equal(calls,1);release();assert.equal((await a).requested,true);await b;
 assert.equal((await resendVerification(firebase,{...user},{storage,now:110000})).retryAfter,50);assert.equal(calls,1);
 await assert.rejects(resendVerification({sendEmailVerification:async()=>{throw Object.assign(Error('limited'),{code:'auth/too-many-requests'})}},user,{storage,now:160000}),{code:'auth/too-many-requests'});
 assert.equal((await resendVerification(firebase,user,{storage,now:160001})).retryAfter,60);
 assert.deepEqual(await resendVerification(firebase,{...user,emailVerified:true},{storage,now:160001}),{needed:false});
});

test('verification returns to the account login and only retries rejected continue URLs',async()=>{
 const user={uid:'return-email',emailVerified:false};
 const settings={url:'https://e36united.cz/member?section=account&mode=login',handleCodeInApp:false};
 for(const code of [null,'auth/unauthorized-continue-uri','auth/invalid-continue-uri','auth/network-request-failed']){
  const calls=[];
  const request=resendVerification({async sendEmailVerification(target,options){
   assert.equal(target,user);
   calls.push(options);
   if(code&&options)throw Object.assign(new Error('rejected'),{code});
  }},user,{storage:{getItem:()=>null,setItem(){}}});
  if(code==='auth/network-request-failed')await assert.rejects(request,{code});
  else assert.equal((await request).requested,true);
  assert.deepEqual(calls,code?.includes('continue-uri')?[settings,undefined]:[settings]);
 }
});
