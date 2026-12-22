import test from 'node:test';
import assert from 'node:assert/strict';
import {memberRuntime} from './helpers/admin-member-runtime.mjs';
import {sendVerification,verificationMessage} from '../worker/domains/mailing/verification.js';

function setup(t){
 const {db,env}=memberRuntime();t.after(()=>db.close());
 db.exec("UPDATE transactional_email_control SET enabled=1,activated_at=CURRENT_TIMESTAMP WHERE id=1");
 const auth={uid:'new',email:'new@example.invalid',emailVerified:false};
 const log=[],state={};
 env.SMTP2GO_TRANSACTIONAL_API_KEY='fixture-only';
 env.FIREBASE_LINKS={fetch:async(url,params)=>{
  log.push([url,JSON.parse(params.body)]);
  return state.denied?new Response(null,{status:403}):Response.json({oobLink:'https://e36-united.firebaseapp.com/__/auth/action?mode=verifyEmail&oobCode=fixture-only'});
 }};
 async function fetchImpl(url,params){
  const payload=JSON.parse(params.body);log.push([url,payload]);
  if(url.includes('accounts:lookup'))return Response.json({users:[{localId:auth.uid,email:auth.email,...state.current}]});
  if(state.ambiguous)throw Error('fixture-only');
  return Response.json({request_id:'ok',data:[{email_id:'fixture'}]});
 }
 const send=async body=>{
  const request=new Request('https://api.e36united.cz/api/me/verification-email',{method:'POST',headers:{Authorization:'Bearer example.invalid'},body});
  const response=await sendVerification(request,env,auth,'https://e36united.cz',{fetchImpl});
  return {status:response.status,...await response.json()};
 };
 return {auth,send,log,env,db,state};
}

test('two simultaneous sends deliver once to the authenticated address with only the branded link',async t=>{
 const {send,log,db}=setup(t);
 const results=await Promise.all([send(),send()]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,429]);
 assert.equal(results.find(r=>r.ok)?.delivery,'united');
 assert.equal(log.length,3);
 assert.deepEqual(log[1],['https://identitytoolkit.googleapis.com/v1/projects/e36-united/accounts:sendOobCode',
  {email:'new@example.invalid',requestType:'VERIFY_EMAIL',returnOobLink:true}]);
 assert.equal(log[2][0],'https://eu-api.smtp2go.com/v3/email/batch');
 const [mail]=log[2][1].emails;
 assert.equal(mail.sender,'E36 United <info@e36united.cz>');
 assert.deepEqual(mail.to,['new@example.invalid']);
 assert.equal(mail.html_body.match(/<a /g).length,1);
 assert.match(mail.html_body,/href="https:\/\/e36united.cz\/overeni#mode=verifyEmail&amp;oobCode=fixture-only" data-no-track/);
 assert.match(mail.text_body,/overeni#mode=verifyEmail&oobCode=fixture-only/);
 assert.doesNotMatch(JSON.stringify(mail),/firebaseapp|example.invalid.*example.invalid|apiKey/);
 assert.doesNotMatch(JSON.stringify(results)+JSON.stringify(db.prepare('SELECT * FROM verification_mail_attempts').all()),/fixture-only|example.invalid/);
 assert.throws(()=>verificationMessage('"><script>invalid'));
});
test('reject supplied recipient, stale ownership and verified account without a link',async t=>{
 const {send,auth,state,log}=setup(t);
 assert.equal((await send('{"email":"other@example.invalid"}')).status,400);
 auth.emailVerified=true;
 assert.equal((await send()).delivery,'verified');
 auth.emailVerified=false;
 state.current={localId:'other'};
 assert.equal((await send()).status,409);
 assert.equal(log.length,1);
});
test('absent credentials or permission do not block built-in delivery',async t=>{
 const {send,env,state,log}=setup(t);
 const binding=env.FIREBASE_LINKS;
 delete env.FIREBASE_LINKS;
 assert.equal((await send()).delivery,'firebase');
 assert.equal(log.length,0);
 env.FIREBASE_LINKS=binding;state.denied=true;
 assert.equal((await send()).delivery,'firebase');
 assert.equal(log.length,2);
});
test('ambiguous delivery never exposes the code, triggers fallback or duplicates mail',async t=>{
 const {send,state,log}=setup(t);
 state.ambiguous=true;
 assert.deepEqual(await send(),{status:502,ok:false,error:'verification_delivery_unknown'});
 assert.equal((await send()).status,429);
 assert.equal(log.length,3);
});
test('existing suppression is respected',async t=>{
 const {send,log,db}=setup(t);
 db.exec("INSERT INTO mailing_contacts(id,email,normalized_email,suppression_status) VALUES('blocked-1','new@example.invalid','new@example.invalid','manually_suppressed')");
 assert.equal((await send()).status,409);assert.equal(log.length,0);
});
