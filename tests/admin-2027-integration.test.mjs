import test from 'node:test';
import assert from 'node:assert/strict';
import {memberRuntime} from './helpers/admin-member-runtime.mjs';
import {routeFio,syncFio,readMovements} from '../worker/domains/fio.js';
import {routeAdminMailing} from '../worker/domains/mailing/index.js';
import {paymentStatement} from '../worker/domains/arrivals.js';
import {readFileSync} from 'node:fs';

const iban='CZ7920100000002400222222',origin='https://e36united.cz';
const booked='2026-12-22',vs='2026000001';
const movement=(id,amount,symbol=vs,currency='CZK')=>({column22:{value:id},column1:{value:amount},column14:{value:currency},column5:symbol?{value:symbol}:null,column0:{value:booked+'+0100'}});
function bank(t){
  const r=memberRuntime();t.after(()=>r.db.close());
  r.db.exec(`UPDATE events SET payment_test_mode=0,payment_iban='${iban}' WHERE id='e';
    UPDATE reservations SET created_at='2026-10-01',amount_paid_czk=0,amount_due_czk=3432,payment_vs='${vs}' WHERE id='r';
    DELETE FROM email_outbox;`);
  r.env.FIO_READ_TOKEN='TESTREADONLY'.repeat(4);
  const statement={info:{iban,bankId:'2010',currency:'CZK'},transactionList:{transaction:[]}};
  let time=Date.parse(booked),version='';
  async function api(data){
    const url=new URL(origin+'/api/admin/fio?eventId=e');
    const request=new Request(url,data?{method:'POST',body:JSON.stringify({version,...data})}:{});
    const res=await routeFio({env:r.env,request,url,auth:{uid:'a'},origin});
    const p=await res.json();if(p.version)version=p.version;
    return {status:res.status,...p};
  }
  async function sync(...rows){
    statement.transactionList.transaction=rows; time+=600000;
    return syncFio(r.env,new Date(time),async(url,options)=>{
      assert.equal(options.method,'GET');assert.match(url,/^https:\/\/fioapi\.fio\.cz\/v1\/rest\/periods\//);
      return Response.json({accountStatement:statement});
    });
  }
  const state=()=>({...r.db.prepare("SELECT amount_paid_czk paid,payment_status status,(SELECT COUNT(*) FROM email_outbox WHERE template_key='reservation_payment') mail FROM reservations WHERE id='r'").get()});
  return {...r,statement,api,sync,state,advance:days=>{time+=days*86400000},now:()=>new Date(time)};
}
test('Fio requires suggestions first, does not retroactively apply, matches full balance once',async t=>{
  const r=bank(t),m=movement(11,3432);
  assert.equal(await r.sync(m),undefined);
  assert.equal((await r.api({action:'mode',mode:'auto'})).status,409);
  await r.api({action:'mode',mode:'suggest'});assert.equal(await r.sync(m),'ok');
  assert.equal((await r.api()).counts.suggestions,1);
  assert.equal((await r.api({action:'mode',mode:'auto'})).status,200);
  assert.equal(await r.sync(m),'ok');assert.equal(r.state().paid,0);
  await r.api(); // refresh the mandate version after switching modes
  assert.equal((await r.api({action:'confirm',movement:'11'})).status,200);
  assert.equal((await r.api({action:'confirm',movement:'11'})).status,409);
  await r.sync(m);assert.deepEqual(r.state(),{paid:3432,status:'paid',mail:1});
  assert.equal((await r.api()).counts.posted,1);
  assert.deepEqual(r.db.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('Fio review queue, exact top-up, unique movement IDs, no outbound payment',async t=>{
  const r=bank(t);
  await r.api({action:'mode',mode:'suggest'});await r.sync();await r.api();await r.api({action:'mode',mode:'auto'});
  await paymentStatement(r.env,{id:'opening',eventId:'e',reservationId:'r',amount:1000,method:'bank',actorId:'a',reason:'local fixture'}).run();
  const rows=[movement(1,1000),movement(2,2432,null),movement(3,5000),movement(4,2432,vs,'EUR'),movement(5,-2432),movement(6,1.05),movement(7,2432,'123')];
  assert.equal(await r.sync(...rows),'ok');assert.equal(r.state().paid,1000);
  const topup=movement(8,2432);
  assert.equal(await r.sync(topup,topup,...rows),'ok');
  assert.equal(await r.sync(topup),'ok');assert.deepEqual(r.state(),{paid:3432,status:'paid',mail:2});
  const data=await r.api();assert.deepEqual(data.counts,{total:7,review:6,suggestions:0,posted:1});
  assert.ok(!JSON.stringify(data).includes(r.env.FIO_READ_TOKEN));
});
test('Fio fails closed for account mismatch, test mode, stale amount and duplicate manual entry',async t=>{
  const r=bank(t);
  await r.api({action:'mode',mode:'suggest'});r.statement.info.iban='wrong';
  assert.equal(await r.sync(movement(1,3432)),'error');
  r.statement.info.iban=iban;await r.sync(movement(2,3432));await r.api();
  r.db.exec('UPDATE reservations SET amount_due_czk=6864');
  assert.equal((await r.api({action:'confirm',movement:'2'})).status,409);
  await paymentStatement(r.env,{id:'opening',eventId:'e',reservationId:'r',amount:3432,method:'bank',actorId:'a',reason:'manual'}).run();
  assert.equal((await r.api({action:'confirm',movement:'2'})).status,409);
  await r.sync(movement(3,3432));assert.equal((await r.api()).counts.review,1);
  r.db.exec('UPDATE events SET payment_test_mode=1');
  assert.equal(await r.sync(movement(4,3432)),undefined);
  assert.equal((await r.api({action:'mode',mode:'auto'})).status,409);
  assert.throws(()=>readMovements({...r.statement,transactionList:{transaction:[movement('bad',100)]}},iban));
});
test('Fio schema upgrades in place and preserves existing ledger',t=>{
  const migration=readFileSync(new URL('../db/migrations/2026-12-22-fio.sql',import.meta.url),'utf8');
  const snapshot=readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8');
  assert.ok(snapshot.includes(migration));
  const r=memberRuntime({schema:snapshot.replace(migration,'')});t.after(()=>r.db.close());
  r.db.exec("INSERT INTO event_payments(id,event_id,reservation_id,amount_czk,method,actor_id,reason) VALUES('legacy','e','r',500,'cash','a','test')");
  const rows=()=>r.db.prepare('SELECT * FROM event_payments').all();const before=rows();
  r.db.exec(migration);r.db.exec(migration);assert.deepEqual(rows(),before);
});
const answer={clarification:'',filters:[{field:'serverDraft',edition:'selected',values:['yes']},{field:'reservationStatus',edition:'selected',values:['none','draft']}],subject:'Dokonči registraci',preheader:'Tvůj plán na sraz',message:'Ahoj, plán máš uložený. Místo získáš až po schválení.',link:'planner'};
async function ai(env,extra={}){
  const url=new URL(origin+'/api/admin/mailing/assistant');
  const request=new Request(url,{method:'POST',body:JSON.stringify({eventId:'e',audience:'Rozpracované plány',brief:'Připomeň dokončení',...extra})});
  const res=await routeAdminMailing({request,url,env,auth:{uid:'a'},origin});
  return {status:res.status,...await res.json()};
}
test('assistant uses only the brief, handles consent and never sends or saves',async t=>{
  const r=memberRuntime();t.after(()=>r.db.close());
  r.db.exec(`UPDATE reservations SET status='draft';UPDATE mailing_contacts SET email='member@example.invalid',normalized_email='member@example.invalid',mailing_consent_status='yes' WHERE id='linked';
    INSERT INTO member_planner_drafts(member_id,event_id,draft_id,payload_json,source_created_at,expires_at) VALUES('m','e','d','{}','2026-04-04','2099-01-01');`);
  let prompt;r.env.AI={run:async(_,params)=>{prompt=JSON.stringify(params);return {response:answer}}};
  const data=await ai(r.env);assert.equal(data.status,200,JSON.stringify(data));assert.equal(data.eligible,1);
  assert.doesNotMatch(prompt+JSON.stringify(data),/example\.invalid|Same Name/);assert.equal(data.segment.rules[0].conditions.length,2);
  assert.equal(data.draft.content.blocks[2].url,origin+'/member?section=reservation');
  r.db.exec("UPDATE mailing_contacts SET mailing_consent_status='no'");
  assert.equal((await ai(r.env)).eligible,0);assert.equal(r.writes,0);
});
test('assistant never falls through to all recipients on ambiguity or service error',async t=>{
  const r=memberRuntime();t.after(()=>r.db.close());
  assert.equal((await ai(r.env)).status,503);
  for(const unsafe of [{filters:[]},{filters:[{field:'all_contacts'}]},{link:'https://invalid'},{clarification:'Myslíš účastníky?'}]){
    r.env.AI={run:async()=>({response:{...answer,...unsafe}})};
    assert.equal((await ai(r.env)).status,422);
  }
  assert.equal((await ai(r.env,{brief:'user@example.invalid'})).status,400);
  assert.equal(r.writes,0);
});
test('Fio keeps two distinct payments with identical VS and amount for review, rejects contradictory records and resumed duplicates',async t=>{
  const r=bank(t);
  await r.api({action:'mode',mode:'suggest'});await r.sync();await r.api();await r.api({action:'mode',mode:'auto'});
  const ambiguous=[movement(71,3432),movement(72,3432)];
  assert.equal(await r.sync(...ambiguous),'ok');
  assert.equal((await r.api()).counts.review,2);
  assert.equal(await r.sync(movement(71,100),movement(71,3432)),'error');
  assert.equal(await r.sync(...ambiguous),'ok');
  assert.deepEqual(r.state(),{paid:0,status:'unpaid',mail:0});
  assert.equal((await r.api()).counts.total,2);
});
test('Fio checkpoints a busy statement without advancing past unseen items',async t=>{
  const r=bank(t);
  await r.api({action:'mode',mode:'suggest'});
  const rows=Array.from({length:25},(_,i)=>movement(i+1,50,null));
  assert.equal(await r.sync(...rows),'error');
  const first=await r.api();
  assert.equal(first.lastOk,null);assert.equal(first.counts.total,20);
  assert.equal(await r.sync(...rows),'ok');
  assert.equal((await r.api()).counts.total,25);
  assert.equal(r.state().paid,0);
});
test('assistant keeps precise preset criteria even when the model omits a condition',async t=>{
  const r=memberRuntime();t.after(()=>r.db.close());
  r.env.AI={run:async()=>({response:{...answer,filters:[{field:'reservationStatus',edition:'selected',values:['pending']}]}})};
  const cabin=await ai(r.env,{audience:'Schválené registrace s chatkou na vybraný ročník'});
  assert.equal(cabin.status,200);
  assert.deepEqual(cabin.segment.rules[0].conditions.map(c=>[c.field,c.values]),[['accommodationKind',['cabin']],['reservationStatus',['approved']]]);
  const previous=await ai(r.env,{audience:'Lidé, kteří dorazili na minulý ročník a letos nemají žádnou registraci'});
  assert.equal(previous.status,200);
  assert.equal(previous.segment.rules.length,2);
  assert.equal(r.writes,0);
});

for (const transition of [['auto','off','suggest'],['auto','suggest'],['suggest','off','suggest']]) {
  test('Fio resumes after four days: '+transition.join(' → '),async t=>{
    const r=bank(t);
    const mode=async value=>{await r.api();assert.equal((await r.api({action:'mode',mode:value})).status,200)};
    await mode('suggest');
    await r.sync();
    if(transition[0]==='auto')await mode('auto');
    const before=(await r.api()).lastOk;
    if(transition.includes('off')){await mode('off');assert.equal(await r.sync(),undefined)}
    r.advance(4);
    await mode('suggest');
    const resumed=await r.api();
    assert.equal(resumed.lastOk,before);
    assert.equal(resumed.autoReady,false);
    assert.equal((await r.api({action:'mode',mode:'auto'})).status,409);
    const missed=movement(91,3432);missed.column0.value='2026-12-23+0100';
    const result=await syncFio(r.env,r.now(),async url=>{
      assert.ok(url.endsWith('/2026-12-20/2026-12-26/transactions.json'));
      return Response.json({accountStatement:{...r.statement,transactionList:{transaction:[missed]}}});
    });
    assert.equal(result,'ok');
    const caughtUp=await r.api();
    assert.equal(caughtUp.autoReady,true);
    assert.equal(caughtUp.counts.suggestions,1);
    assert.equal(caughtUp.lastOk,r.now().toISOString());
    await mode('auto');await r.sync(missed);
    assert.equal(r.state().paid,0);
    await r.api();
    assert.equal((await r.api({action:'confirm',movement:'91'})).status,200);
    await r.sync(missed);
    assert.deepEqual(r.state(),{paid:3432,status:'paid',mail:1});
  });
}
test('Fio starts a new IBAN without carrying over the old window or consent',async t=>{
  const r=bank(t);
  await r.api({action:'mode',mode:'suggest'});await r.sync();await r.api();
  await r.api({action:'mode',mode:'off'});await r.api();
  r.db.exec("UPDATE events SET payment_iban='CZ7920100000002400111111' WHERE id='e'");
  await r.api({action:'mode',mode:'suggest'});
  const next=await r.api();
  assert.equal(next.lastOk,null);assert.equal(next.autoReady,false);
  assert.equal((await r.api({action:'mode',mode:'auto'})).status,409);
  assert.equal(await r.sync(),'error');
  assert.equal((await r.api()).lastOk,null);
});
test('Fio preserves the last successful check after an incomplete fetch and blocks auto on stale history',async t=>{
  const r=bank(t);
  await r.api({action:'mode',mode:'suggest'});await r.sync();
  const last=(await r.api()).lastOk;
  await r.api({action:'mode',mode:'off'});await r.api();
  r.advance(90);
  await r.api({action:'mode',mode:'suggest'});
  assert.equal(await r.sync(),'error');
  const stale=await r.api();
  assert.match(stale.error,/88/);assert.equal(stale.lastOk,last);
  assert.equal((await r.api({action:'mode',mode:'auto'})).status,409);
});
