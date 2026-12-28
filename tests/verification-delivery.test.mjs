import {accountMailHtml,unitedMailHeader,firebasePasswordTemplate} from '../worker/domains/mailing/united-header.js';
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
 const send=async (body,{query='',headers={}}={})=>{
  const request=new Request('https://api.e36united.cz/api/me/verification-email'+query,{
   method:'POST',headers:{Authorization:'Bearer example.invalid',...headers},body,duplex:'half'
  });
  const response=await sendVerification(request,env,auth,'https://e36united.cz',{fetchImpl});
  return {status:response.status,...await response.json()};
 };
 return {auth,send,log,env,db,state};
}

test('a zero-byte POST reaches built-in delivery with or without a body stream',async t=>{
 const {send,env,log}=setup(t);
 delete env.FIREBASE_LINKS;
 const expected={status:200,ok:true,delivery:'firebase'};
 assert.deepEqual(await send(),expected);
 assert.deepEqual(await send('',{headers:{'Content-Length':'0'}}),expected);
 assert.deepEqual(await send(new ReadableStream({start(c){c.close()}})),expected);
 assert.equal(log.length,0);
});
test('an empty stream on branded delivery still reserves one attempt and sends only once',async t=>{
 const {send,log}=setup(t);
 assert.deepEqual(await send(new Uint8Array(0)),{status:200,ok:true,delivery:'united'});
 assert.equal((await send()).status,429);
 assert.equal(log.length,3);
});
test('reject parameters, nonempty bodies and broken streams before any delivery attempt',async t=>{
 const {send,log,db}=setup(t);
 const invalid={status:400,ok:false,error:'unexpected_parameters'};
 assert.deepEqual(await send('',{query:'?email=other@example.invalid'}),invalid);
 assert.deepEqual(await send(' '),invalid);
 assert.deepEqual(await send('x',{headers:{'Content-Length':'0'}}),invalid);
 assert.deepEqual(await send(new ReadableStream({start(c){
  c.enqueue(new Uint8Array(0));c.enqueue(new Uint8Array([0]));c.close();
 }})),invalid);
 assert.deepEqual(await send(new ReadableStream({start(c){c.error(new Error('interrupted'))}})),invalid);
 assert.equal(log.length,0);
 assert.equal(db.prepare('SELECT count(*) AS n FROM verification_mail_attempts').get().n,0);
});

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
 assert.equal(mail.subject,'Ověření e-mailu pro Váš E36 United účet');
 assert.match(mail.text_body,/pro Váš E36 United účet[\s\S]*\nTým E36 United$/);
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

test('security messages keep the shared United header and one link of the right kind',()=>{
 const {subject,html:reset}=firebasePasswordTemplate();
 assert.equal(subject,'Obnovení hesla pro Váš E36 United účet');
 const verification=verificationMessage('fixture-only').html_body;
 for(const html of [reset,verification]){
  assert.ok(html.includes(unitedMailHeader()));
  assert.match(html,/pro Váš E36 United účet/);
  assert.equal(html.match(/Tým E36 United/g)?.length,1);
  assert.doesNotMatch(html,/aplikac[ei]|e36-united|%APP_NAME%/i);
  assert.equal(html.match(/<a /g).length,1);
  assert.match(html,/data-no-track/);
  assert.match(html,/info@e36united\.cz/);
 }
 assert.equal(reset.match(/%LINK%/g).length,1);
 assert.match(reset,/href="%LINK%"/);
 assert.match(reset,/%EMAIL%/);
 assert.doesNotMatch(verification,/%LINK%|%EMAIL%/);
 assert.throws(()=>accountMailHtml('resetPassword','https://e36united.cz/overeni#mode=verifyEmail&oobCode=fixture-only'));
 assert.throws(()=>accountMailHtml('verifyEmail','%LINK%'));
 assert.throws(()=>accountMailHtml('verifyEmail','https://example.invalid/'));
 assert.throws(()=>accountMailHtml('verifyEmail','https://e36united.cz/overeni#mode=verifyEmail&oobCode=fixture" onclick="bad'));
});
