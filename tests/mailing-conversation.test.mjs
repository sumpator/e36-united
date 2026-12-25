import test from 'node:test';
import assert from 'node:assert/strict';
import {memberRuntime} from './helpers/admin-member-runtime.mjs';
import {routeAdminMailing} from '../worker/domains/mailing/index.js';
import {previewMailingSegment} from '../worker/domains/mailing/segments.js';
import {paintCodes} from '../mailing-intent.js';
import {interpret} from '../mailing-compose.js';

function setup(t){
  const r=memberRuntime();
  t.after(()=>{r.db.close();assert.equal(r.writes,0);assert.equal(r.mediaReads,0)});
  r.db.exec(`UPDATE mailing_contacts SET email='member@example.invalid',normalized_email='member@example.invalid',mailing_consent_status='yes' WHERE id='linked';
    UPDATE events SET is_current=0;
    INSERT INTO events(id,year,title,is_current,starts_on,ends_on) VALUES('next',2027,'United 2027',1,'2027-06-11','2027-06-13');
    INSERT INTO reservations(id,member_id,event_id,status,crew) VALUES ('n26','n','e','approved',2),('n27','n','next','pending',2),('m27','m','next','rejected',1);
    UPDATE cars SET color='Modrá' WHERE id='c';
    UPDATE cars SET color='Hellrot' WHERE id='c2';
    UPDATE reservations SET meal_items='[{"kind":"breakfast","quantity":2},{"kind":"dinner","quantity":1},{"kind":"lunch","quantity":0}]' WHERE id IN ('r','n27');
    UPDATE reservations SET meal_items='[{"kind":"breakfast","quantity":1},{"kind":"lunch","quantity":2},{"kind":"dinner","quantity":1}]' WHERE id='n26';`);
  async function ask(message,extra={}){
    const origin='https://e36united.cz',url=new URL(origin+'/api/admin/mailing/assistant');
    const request=new Request(url,{method:'POST',body:JSON.stringify({version:2,eventId:'next',message,...extra})});
    const res=await routeAdminMailing({request,url,env:r.env,auth:{uid:'a'},origin});
    return {status:res.status,...await res.json()};
  }
  async function matches(message,expected,extra={}){
    const result=await ask(message,extra);
    assert.equal(result.status,200,message+' · '+JSON.stringify(result));
    const {recipients}=await previewMailingSegment(r.env,result.segment);
    assert.deepEqual(recipients.map(c=>c.memberId).sort(),expected,message);
    assert.equal(result.matching,expected.length);
    assert.doesNotMatch(JSON.stringify(result),/example\.invalid|Same Name|private\//);
    return result;
  }
  return {...r,ask,matches};
}
test('United chat · Czech registration, food within year and garage including secondary car',async t=>{
  const {matches}=setup(t);
  await matches('Pošli na členy s registrací',['n']);
  const meals=await matches('Pošli na registrované v roce 2026 s polopenzí',['m']);
  assert.equal(meals.eligible,1);assert.equal(meals.awaiting,'brief');
  await matches('registrovani 2026 s plnou penzi',['n']);
  await matches('Registrovaní 2027 s polopenzí',['n']);
  await matches('všem vo mají červené auto v profilu',['m']);
  await matches('Všem co mají hlavní auto červené',[]);
  await matches('všem s hlavním modrým autem',['m']);
  await matches('Všichni s červeným autem a registrací 2027',[]);
  await matches('členům s registrací 2026 kromě těch s červeným autem',['n']);
  await matches('Lidem s registrací na rok 2026 a bez registrace 2027',[]);
  await matches('členové s registrací 2026 a letos se zaregistrovali',['n']);
  assert.deepEqual(paintCodes('červená metalíza'),['red']);
  assert.deepEqual(paintCodes('Rotterdam'),[]);
  assert.deepEqual(paintCodes('Alpinweiß'),['white']);
});
test('United chat · missing data, contradictory requests and unknown criteria never select everyone',async t=>{
  const {ask,matches,db}=setup(t);
  const none=await matches('registrovaní 2025 s polopenzí',[]);
  assert.match(none.warnings[0],/2025/);
  for(const prompt of ['všem registrovaným z Prahy','všem bez červeného auta','všem kromě lidí s polopenzí 2025',
    'registrovaní v roce 2035','všichni členové s platbou','ti co byli na United 2026','schválené i zamítnuté registrace',
    'všem kromě registrovaných 2026 s modrým autem','všem co nemají zaplacenou rezervaci','2026 a 2027']){
    const result=await ask(prompt);
    assert.equal(result.clarify,true,prompt+' '+JSON.stringify(result));assert.ok(!result.segment&&!result.draft);
  }
  db.exec("UPDATE reservations SET meal_items='invalid' WHERE id='r'");
  await matches('registrovaní 2026 s polopenzí',[]);
  assert.equal((await ask('napiš na a@example.invalid')).status,400);
});
test('United chat · no AI cost by default, narrowing and exceptions keep event, no consent bypass',async t=>{
  const {env,db,matches,ask}=setup(t);let calls=0;
  env.AI={run(){calls++;throw Error('offline')}};
  const first=await matches('Registrovaní v roce 2026',['m','n']);
  const prior={eventId:'next',segment:first.segment,awaiting:'brief'};
  const narrowed=await matches('jen s polopenzí',['m'],{prior});
  const result=await matches('Popros je o kontrolu stravování.',['m'],{prior:{...prior,segment:narrowed.segment}});
  assert.equal(result.model,false);
  assert.equal(result.draft.content.blocks.at(-1).url,'https://e36united.cz/member?section=reservation');
  await matches('vynech ty s polopenzí',['n'],{operation:'audience',prior:{...prior,awaiting:null}});
  const denied=await ask('Napiš všem', {prior:{...prior,segment:{version:2,match:'all',rules:[{type:'all_contacts'}]}}});
  assert.equal(denied.clarify,true);
  db.exec("UPDATE mailing_contacts SET mailing_consent_status='no'");
  const no=await matches('Pošli registrovaným v roce 2026 s polopenzí, ať si zkontrolují stravu.',['m']);
  assert.equal(no.eligible,0);assert.ok(no.draft.subject);
  const edit=await ask('Předmět: Potkáme se?',{operation:'edit',source:'Ahoj',field:'subject'});
  assert.equal(edit.value,'Potkáme se?');assert.equal(calls,0);
  env.MAILING_AI_WORKERS_FREE='1';
  const fallback=await matches('Pozvi registrované na sraz',['n']);
  assert.equal(calls,1);assert.equal(fallback.model,false);
});
test('United chat · model cannot change recipients, invent prices, send or receive member records',async t=>{
  const {env,matches,ask}=setup(t);const prompts=[];
  env.MAILING_AI_WORKERS_FREE='1';
  let response={subject:'Přijedeš?',heading:'Čas na United',preheader:'Zkontroluj si pobyt.',message:'Mrkni na svou rezervaci.',link:'reservation',clarification:'',filters:[{type:'all_contacts'}]};
  env.AI={run:async(_,params)=>{prompts.push(params.messages.at(-1).content);return {response}}};
  const ok=await matches('Registrovaní 2026 s polopenzí. Připomeň kontrolu pobytu.',['m']);
  assert.equal(ok.model,true);assert.equal(ok.draft.subject,response.subject);
  assert.doesNotMatch(prompts[0],/Same Name|example\.invalid|polopenz|Hellrot|EU-MEMBER/);
  response={...response,message:'Vstupné je 938 Kč.'};
  assert.equal((await ask('členům s registrací, pozvi je na sraz')).clarify,true);
  response={audience:'Členové s registrací',brief:'Pozvi na sraz'};
  const proposed=await ask('pozvánka pro zájemce o kemp');
  assert.equal(proposed.clarify,true);assert.ok(proposed.proposal&&!proposed.segment&&!proposed.draft);
  const count=prompts.length;
  assert.equal((await ask('Zkrať text',{operation:'edit',source:'Ahoj user@example.invalid',field:'message'})).clarify,true);
  assert.equal(prompts.length,count);
});
test('United chat · both public and local interpreter understand these combined prompts',()=>{
  const events=[{id:'e',year:2026},{id:'next',year:2027}];
  for(const message of ['Pošli všem registrovaným, že máme novinky','všem vo mají červené auto v profilu – pozvi je na sraz','Pozvi členy s registrací na sraz','Členům s registrací: připomeň kontrolu posádky','registrovaní v roce 2026 s polopenzí, popros o fotky']){
    const result=interpret(message,'',events,'next');
    assert.ok(result.brief&&result.segment.rules.length,message);
  }
});
test('United chat · an invitation links to the public planner and never promises capacity',async t=>{
  const {env,ask,matches}=setup(t);
  env.MAILING_AI_WORKERS_FREE='1';
  const response={subject:'Červená na United',heading:'Přijedeš?',preheader:'Přijď se svou červenou E36, máme tam místo',message:'Vezmi svou E36 do Zbraslavic!',link:'planner',clarification:''};
  let payload;
  env.AI={run:async(_,params)=>{payload=JSON.parse(params.messages.at(-1).content);return {response:structuredClone(response)}}};
  const brief='Pozvi je na United 2027 do Zbraslavic. Dvě krátké věty, bez cen a bez vykřičníků. Odkaz na plánování víkendu.';
  const invitation=await matches('Členové s červeným autem',['m'],{brief});
  assert.equal(payload.barvaVeFiltru,'Červená');
  assert.equal(invitation.draft.content.blocks.at(-1).url,'https://e36united.cz/#planer');
  assert.equal(invitation.draft.content.blocks.at(-1).label,'Naplánovat víkend');
  assert.doesNotMatch(JSON.stringify(invitation.draft),/máme tam místo|!|Dokončit registraci/);
  const none=await matches('Členové s červeným autem',['m'],{brief:'Pozvi je na sraz bez odkazu.'});
  assert.equal(none.draft.content.blocks.some(b=>b.type==='cta'),false);
  const saved=await ask('Členové s uloženým plánem',{brief:'Připomeň dokončení registrace.'});
  assert.equal(saved.draft.content.blocks.at(-1).label,'Dokončit registraci');
  response.message='Ještě jsou volné chatky.';
  const unsafe=await ask('Členové s registrací',{brief});
  assert.ok(unsafe.clarify&&!unsafe.draft);
  response.value='Máme pro tebe místo v apartmánu.';
  const unsafeEdit=await ask('Zkrať text',{operation:'edit',source:'Zkontroluj si pobyt.',field:'message'});
  assert.ok(unsafeEdit.clarify&&!unsafeEdit.value);
});
test('United chat · explicit sentence limits apply to generated copy and edits, preserving dates and pasted text',async t=>{
  const {ask,env}=setup(t);
  env.MAILING_AI_WORKERS_FREE='1';
  const original='Přivezeš svou červenou E36 do Zbraslavic? Vyber si, jak dlouho zůstaneš. Chceš dokončit plán, tak mrkni na event.';
  const edit='Vjezd platí do 31. 1. 2027. Mrkni na plán! Uvidíme se.';
  const response={subject:'Přijedeš?',preheader:'Na otočku, nebo na celý víkend?',message:original,heading:'Červená na United',link:'planner',clarification:''};
  env.AI={run:async(_,params)=>({response:params.response_format.json_schema.properties.value?{value:edit}:{...response}})};
  const result=await ask('vsem vo mají červené auto v profilu: Pozvi je na United 2027 do Zbraslavic. Dvě krátké věty, bez cen a bez vykřičníků. Odkaz na plánování víkendu.');
  assert.equal(result.draft.content.blocks[1].text,original.split(' Chceš')[0]);
  assert.equal(result.draft.content.blocks.at(-1).label,'Naplánovat víkend');
  const op={operation:'edit',field:'message',source:edit};
  assert.equal((await ask('Zkrať na 2 věty bez vykřičníků',op)).value,'Vjezd platí do 31. 1. 2027. Mrkni na plán.');
  assert.equal((await ask('V jedné větě',op)).value,'Vjezd platí do 31. 1. 2027.');
  assert.equal((await ask('Alespoň dvě věty',op)).value,edit);
  assert.equal((await ask('Text: Dvě věty. Jedna. Druhá.',op)).value,'Dvě věty. Jedna. Druhá.');
});
