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
