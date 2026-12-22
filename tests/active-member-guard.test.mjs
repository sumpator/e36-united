import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import worker from '../cloudflare-worker-media.js';
import { isProtectedMemberRoute } from '../worker/router.js';

const allowedOrigin = 'https://e36united.cz';
const firebaseJwksUrl = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const memberId = 'phase1b-member';
const now = Math.floor(Date.now() / 1000);
const keys = await crypto.subtle.generateKey({
  name: 'RSASSA-PKCS1-v1_5',
  modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]),
  hash: 'SHA-256',
}, true, ['sign', 'verify']);
const publicJwk = await crypto.subtle.exportKey('jwk', keys.publicKey);
Object.assign(publicJwk, { alg: 'RS256', kid: 'phase1b-test-key', use: 'sig' });

function encodeJson(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

const tokenHeader = encodeJson({ alg: 'RS256', kid: publicJwk.kid, typ: 'JWT' });
const tokenPayload = encodeJson({
  aud: 'e36-united',
  iss: 'https://securetoken.google.com/e36-united',
  sub: memberId,
  email: 'phase1b@example.test',
  email_verified: true,
  name: 'Phase 1B Member',
  auth_time: now - 5,
  iat: now - 5,
  exp: now + 3600,
});
const tokenSignature = await crypto.subtle.sign(
  'RSASSA-PKCS1-v1_5',
  keys.privateKey,
  new TextEncoder().encode(`${tokenHeader}.${tokenPayload}`),
);
const firebaseToken = `${tokenHeader}.${tokenPayload}.${Buffer.from(tokenSignature).toString('base64url')}`;
const originalFetch = globalThis.fetch;

test.before(() => {
  globalThis.fetch = async (input, init) => {
    if (String(input) === firebaseJwksUrl) {
      return new Response(JSON.stringify({ keys: [publicJwk] }), {
        headers: { 'Cache-Control': 'max-age=3600', 'Content-Type': 'application/json' },
      });
    }
    return await originalFetch(input, init);
  };
});

test.after(() => {
  globalThis.fetch = originalFetch;
});

function createRuntime(member = null) {
  const database = new DatabaseSync(':memory:');
  // Bootstrap now atomically enqueues mail; use the canonical current schema, not a partial copy.
  database.exec(readFileSync(new URL('../db/schema.sql',import.meta.url),'utf8'));
  if (member) {
    database.prepare(`
      INSERT INTO members (id, member_code, email, name, nickname, phone, role, status, email_verified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      memberId,
      'EU-PHASE1B',
      'phase1b@example.test',
      'Phase 1B Member',
      'Guard',
      '',
      member.role || 'member',
      member.status,
      1,
    );
  }

  const queries = [];
  const DB = {
    prepare(sql) {
      queries.push(sql.replace(/\s+/g, ' ').trim());
      const statement = database.prepare(sql);
      let values = [];
      const prepared = {
        bind(...nextValues) {
          values = nextValues;
          return prepared;
        },
        async first() {
          return statement.get(...values) || null;
        },
        async all() {
          return { results: statement.all(...values) };
        },
        async run() {
          const result = statement.run(...values);
          return { meta: { changes: Number(result.changes || 0) } };
        },
      };
      return prepared;
    },
    async batch(statements) {
      return await Promise.all(statements.map(statement => statement.run()));
    },
  };

  return { database, env: { DB, MEDIA: {} }, queries };
}

function authenticatedRequest(path, method = 'GET') {
  return new Request(`https://api.e36united.cz${path}`, {
    method,
    headers: { Authorization: `Bearer ${firebaseToken}`, Origin: allowedOrigin },
  });
}

async function forbiddenBody(response) {
  assert.equal(response.status, 403);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), allowedOrigin);
  assert.deepEqual(await response.json(), {
    ok: false,
    error: 'active_member_required',
    message: 'Aktivní členství je vyžadováno.',
  });
}

test('route classification covers every explicit protected Member contract and excludes public, bootstrap, Admin and unknown routes', () => {
  const protectedRoutes = [
    ['POST', '/api/planner-handoffs/claim'],
    ['GET', '/api/navigation-state'],
    ['GET', '/api/united-club'],
    ['GET', '/api/united-club/members'],
    ['GET', '/api/united-club/gallery-links'],
    ['GET', '/api/united-club/members/EU-OTHER'],
    ['GET', '/api/united-club/members/EU-OTHER/media/cars/photo-1'],
    ['POST', '/api/history/claims'],
    ['POST', '/api/history/completed'],
    ['GET', '/api/history/evidence/evidence-1'],
    ['GET', '/api/planner-draft'],
    ['PUT', '/api/planner-draft'],
    ['DELETE', '/api/planner-draft'],
    ['GET', '/api/reservations/current'],
    ['PUT', '/api/reservations/current'],
    ['GET', '/api/cars'],
    ['POST', '/api/cars'],
    ['GET', '/api/cars/media/photo-1'],
    ['PUT', '/api/cars/car-1'],
    ['DELETE', '/api/cars/car-1'],
    ['POST', '/api/cars/car-1/primary'],
    ['POST', '/api/cars/car-1/photos'],
    ['PUT', '/api/cars/car-1/photos'],
    ['POST', '/api/gallery/submissions'],
    ['GET', '/api/gallery/mine'],
    ['GET', '/api/gallery/mine/media/submission-1'],
  ];
  for (const [method, pathname] of protectedRoutes) {
    assert.equal(isProtectedMemberRoute(method, pathname), true, `${method} ${pathname}`);
  }

  const exceptions = [
    ['GET', '/api/health'],
    ['GET', '/api/gallery/approved'],
    ['GET', '/api/events/current'],
    ['GET', '/api/accommodation/media/option-1'],
    ['GET', '/api/gallery/media/submission-1'],
    ['POST', '/api/bootstrap'],
    ['GET', '/api/me'],
    ['GET', '/api/admin/overview'],
    ['GET', '/api/unknown'],
  ];
  for (const [method, pathname] of exceptions) {
    assert.equal(isProtectedMemberRoute(method, pathname), false, `${method} ${pathname}`);
  }
});

test('valid Firebase identity with an active member reaches a protected Garage route', async () => {
  const runtime = createRuntime({ status: 'active' });
  const response = await worker.fetch(authenticatedRequest('/api/cars'), runtime.env);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, cars: [] });
  assert.equal(runtime.queries.some(sql => sql.includes('FROM members')), true);
  assert.equal(runtime.queries.some(sql => sql.includes('FROM cars c')), true);
  runtime.database.close();
});

for (const [status, path] of [
  ['inactive', '/api/cars'],
  ['blocked', '/api/reservations/current'],
  ['suspended', '/api/history/evidence/evidence-1'],
]) {
  test(`${status} member is denied before the protected domain handler`, async () => {
    const runtime = createRuntime({ status });
    const response = await worker.fetch(authenticatedRequest(path), runtime.env);

    await forbiddenBody(response);
    assert.equal(runtime.queries.length, 1);
    assert.equal(runtime.queries[0].includes('FROM members'), true);
    runtime.database.close();
  });
}

test('authenticated Firebase identity without a member row is denied protected Planner access', async () => {
  const runtime = createRuntime();
  const response = await worker.fetch(authenticatedRequest('/api/planner-draft'), runtime.env);

  await forbiddenBody(response);
  assert.equal(runtime.queries.length, 1);
  assert.equal(runtime.queries[0].includes('FROM members'), true);
  runtime.database.close();
});

test('public health remains accessible without Firebase or active-member authorization', async () => {
  const runtime = createRuntime();
  runtime.database.prepare("INSERT INTO events (id,year,title) VALUES ('event-1',2026,'Fixture')").run();
  const response = await worker.fetch(new Request('https://api.e36united.cz/api/health', {
    headers: { Origin: allowedOrigin },
  }), runtime.env);

  assert.equal(response.status, 200);
  assert.equal((await response.json()).events, 1);
  assert.equal(runtime.queries.some(sql => sql.includes('FROM members')), false);
  runtime.database.close();
});

test('inactive member can still use /api/me to discover the current status', async () => {
  const runtime = createRuntime({ status: 'inactive' });
  const response = await worker.fetch(authenticatedRequest('/api/me'), runtime.env);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.profileExists, true);
  assert.equal(payload.member.id, memberId);
  assert.equal(payload.member.status, 'inactive');
  runtime.database.close();
});

test('missing member can still use bootstrap to create the current active profile', async () => {
  const runtime = createRuntime();
  const response = await worker.fetch(new Request('https://api.e36united.cz/api/bootstrap', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${firebaseToken}`,
      'CF-Connecting-IP':'192.0.2.1',
      'Content-Type': 'application/json',
      Origin: allowedOrigin,
    },
    body: JSON.stringify({ name: 'Phase 1B Member', nickname: 'Guard' }),
  }), runtime.env);
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.profileExists, true);
  assert.equal(payload.member.id, memberId);
  assert.equal(payload.member.status, 'active');
  assert.equal(runtime.database.prepare("SELECT COUNT(*) n FROM email_outbox WHERE member_id=? AND template_key='account_created'").get(memberId).n,1);
  const qr=runtime.database.prepare('SELECT token FROM member_qr_identities WHERE member_id=?').get(memberId);assert.match(qr.token,/^[a-f0-9]{48}$/);assert.equal('qr' in payload.member,false);
  runtime.database.close();
});

test('existing inactive member cannot use bootstrap as a profile-mutation bypass', async () => {
  const runtime = createRuntime({ status: 'blocked' });
  const response = await worker.fetch(authenticatedRequest('/api/bootstrap', 'POST'), runtime.env);

  await forbiddenBody(response);
  assert.equal(runtime.queries.length, 1);
  assert.equal(runtime.queries[0].includes('FROM members'), true);
  runtime.database.close();
});

test('Admin authorization stays separate from the Member guard', async () => {
  const activeAdmin = createRuntime({ role: 'admin', status: 'active' });
  const activeResponse = await worker.fetch(authenticatedRequest('/api/admin/unknown'), activeAdmin.env);
  assert.equal(activeResponse.status, 404);
  assert.equal((await activeResponse.json()).error, 'not_found');
  activeAdmin.database.close();

  const blockedAdmin = createRuntime({ role: 'admin', status: 'blocked' });
  const blockedResponse = await worker.fetch(authenticatedRequest('/api/admin/unknown'), blockedAdmin.env);
  assert.equal(blockedResponse.status, 403);
  assert.equal((await blockedResponse.json()).error, 'admin_forbidden');
  blockedAdmin.database.close();
});

test('Mailing routes stay behind the existing active-Admin authorization boundary', async () => {
  const activeAdmin = createRuntime({ role: 'admin', status: 'active' });
  const activeResponse = await worker.fetch(authenticatedRequest('/api/admin/mailing/unknown'), activeAdmin.env);
  assert.equal(activeResponse.status, 404);
  assert.equal((await activeResponse.json()).error, 'mailing_not_found');
  activeAdmin.database.close();

  const blockedAdmin = createRuntime({ role: 'admin', status: 'blocked' });
  const blockedResponse = await worker.fetch(authenticatedRequest('/api/admin/mailing/unknown'), blockedAdmin.env);
  assert.equal(blockedResponse.status, 403);
  assert.equal((await blockedResponse.json()).error, 'admin_forbidden');
  blockedAdmin.database.close();
});

test('funnel identity and Admin endpoints preserve authorization before tracking writes',async()=>{
  const blocked=createRuntime({status:'blocked'});
  await forbiddenBody(await worker.fetch(authenticatedRequest('/api/planner-handoffs/claim','POST'),blocked.env));
  for(const path of ['/api/admin/funnel','/api/admin/attention']){
    const response=await worker.fetch(authenticatedRequest(path),blocked.env);assert.equal(response.status,403);assert.equal((await response.json()).error,'admin_forbidden');
  }
  assert.equal(blocked.queries.some(sql=>/public_planner_handoffs|member_onboarding/.test(sql)),false);blocked.database.close();
});
test('every Member 360, search, QR and private media route verifies active Admin before projection',async()=>{
 for(const path of ['/api/admin/members?q=Same','/api/admin/members/m','/api/admin/members/m/club','/api/admin/members/m/qr','/api/admin/members/m/media/cars/c/p','/api/admin/members/m/media/history/h/p','/api/admin/members/m/media/photos/p','/api/admin/member-qr/resolve']){
  const method=path.endsWith('/resolve')?'POST':'GET';
  for(const identity of [{role:'member',status:'active'},{role:'admin',status:'blocked'},{role:'admin',status:'inactive'}]){
   const r=createRuntime(identity);assert.equal((await worker.fetch(authenticatedRequest(path,method),r.env)).status,403,path);assert.equal(r.queries.length,1);r.database.close();
  }
  const r=createRuntime({role:'admin',status:'active'});assert.equal((await worker.fetch(new Request('https://api.e36united.cz'+path,{method,headers:{Origin:allowedOrigin}}),r.env)).status,401);assert.equal(r.queries.length,0);r.database.close();
 }
});

test('Stage 3 dashboard/preferences routes enforce active Admin before any dashboard SQL or write',async()=>{
 for(const [method,path]of [['GET','/api/admin/dashboard?eventId=e'],['GET','/api/admin/preferences'],['PUT','/api/admin/preferences']]){
  for(const identity of [{role:'member',status:'active'},{role:'admin',status:'blocked'},{role:'admin',status:'inactive'}]){
   const r=createRuntime(identity);assert.equal((await worker.fetch(authenticatedRequest(path,method),r.env)).status,403);assert.equal(r.queries.length,1);r.database.close();
  }
  const r=createRuntime({role:'admin',status:'active'});assert.equal((await worker.fetch(new Request('https://api.e36united.cz'+path,{method,headers:{Origin:allowedOrigin}}),r.env)).status,401);assert.equal(r.queries.length,0);r.database.close();
 }
});

test('guest, member and admin authorization for 2027 meals, reservations and personal data',async()=>{
 const runtime=createRuntime({status:'active'}),db=runtime.database,env=runtime.env;
 try{
 db.exec("INSERT INTO members(id,member_code,email,name,nickname,role,status) VALUES('other','EU-OTHER','other@example.invalid','Other','Other','member','active');");
 db.exec("INSERT INTO events(id,year,title,starts_on,ends_on,is_current,registration_status) VALUES('united-2027',2027,'United 2027','2027-06-11','2027-06-13',1,'closed')");
 db.prepare("INSERT INTO reservations(id,member_id,event_id,arrival,crew,accommodation,status,attendance_type,admission_czk,amount_due_czk) VALUES('own',?,'united-2027','Pátek',2,'Bez ubytování','approved','full_weekend',500,500)").run(memberId);
 db.exec("INSERT INTO reservations(id,member_id,event_id,arrival,crew,accommodation,status,attendance_type,admission_czk,amount_due_czk) VALUES('other-res','other','united-2027','Pátek',2,'Bez ubytování','approved','full_weekend',500,500)");
 db.exec("INSERT INTO event_meals(event_id,day,kind,price_czk,available) VALUES('united-2027','2027-06-12','dinner',142,1)");
 env.clock=()=>new Date('2027-01-15T12:00:00Z');
 const req=(path,body,guest=false)=>new Request('https://api.e36united.cz'+path,{method:body?'PUT':'GET',headers:{Origin:allowedOrigin,...(!guest?{Authorization:'Bearer '+firebaseToken}:{}),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const send=(path,body,guest=false)=>worker.fetch(req(path,body,guest),env);
 const order={items:[{day:'2027-06-12',kind:'dinner',quantity:2}],total:284,revision:0};
 for(const [path,body] of [['/api/reservations/own/meals',null],['/api/reservations/own/meals',order],['/api/reservations/current',null],['/api/cars',null],['/api/admin/reservations',null]]){
   assert.equal((await send(path,body,true)).status,401,path);
 }
 assert.equal((await send('/api/reservations/other-res/meals')).status,404);
 assert.equal((await send('/api/reservations/other-res/meals',order)).status,404);
 assert.equal((await send('/api/admin/reservations/other-res/meals',order)).status,403);
 assert.equal((await send('/api/admin/events/united-2027/kitchen')).status,403);
 assert.equal((await send('/api/admin/members')).status,403);
 assert.equal((await send('/api/reservations/own/meals',{...order,total:1})).status,409);
 assert.equal((await send('/api/reservations/own/meals',order)).status,200);
 assert.equal(db.prepare("SELECT amount_due_czk FROM reservations WHERE id='own'").get().amount_due_czk,784);
 db.prepare("UPDATE members SET role='admin' WHERE id=?").run(memberId);
 assert.equal((await send('/api/admin/reservations/other-res/meals',order)).status,200);
 const kitchen=await send('/api/admin/events/united-2027/kitchen');assert.equal(kitchen.status,200);
 assert.equal((await kitchen.json()).rows[0].quantity,4);
 assert.equal(db.prepare("SELECT amount_due_czk FROM reservations WHERE id='other-res'").get().amount_due_czk,784);
 db.prepare("UPDATE members SET role='member',status='inactive' WHERE id=?").run(memberId);
 assert.equal((await send('/api/reservations/own/meals')).status,403);
 assert.equal(db.prepare('SELECT count(*) n FROM event_payments').get().n,0);
 }finally{db.close()}
});

async function restrictedRequest(path,method='GET',body,claims={email_verified:false},ip='192.0.2.1'){
  const payload=encodeJson({...JSON.parse(Buffer.from(tokenPayload,'base64url')),...claims});
  const message=tokenHeader+'.'+payload;
  const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(message));
  return new Request('https://api.e36united.cz'+path,{method,headers:{
    Origin:allowedOrigin,Authorization:'Bearer '+message+'.'+Buffer.from(signature).toString('base64url'),
    'Content-Type':'application/json','CF-Connecting-IP':ip
  },body:body?JSON.stringify(body):undefined});
}
test('unverified Firebase claim cannot access club, community, uploads, registration, judges or Admin even with a verified DB record',async t=>{
  const r=createRuntime({status:'active',role:'admin'});t.after(()=>r.database.close());
  for(const [method,path] of [
    ['GET','/api/united-club'],['GET','/api/united-club/members/EU-MEMBER'],['GET','/api/united-club/gallery-links'],
    ['GET','/api/united-club/members/EU-MEMBER/media/cars/1'],['POST','/api/gallery/submissions'],
    ['POST','/api/history/claims'],['POST','/api/history/note'],['POST','/api/cars/1/photos'],['PUT','/api/cars/1/photos'],
    ['PUT','/api/reservations/current'],['POST','/api/reservations/current/requests'],['PUT','/api/reservations/r/meals'],
    ['PUT','/api/preliminary-reservations/current'],['POST','/api/live/photos'],['PUT','/api/live/votes/1'],
    ['POST','/api/live/judge/entries/1/close'],['GET','/api/live/state'],['POST','/api/merch/orders'],
    ['GET','/api/me/mailing-preference'],['PUT','/api/me/mailing-preference'],
    ['GET','/api/admin/members'],['GET','/api/admin/private-polls/id/results'],
    ['GET','/api/admin/events/e/live/members'],['POST','/api/admin/fio']
  ]){
    const res=await worker.fetch(await restrictedRequest(path,method),r.env);
    assert.equal(res.status,403,path);
    assert.equal((await res.json()).error,path.startsWith('/api/admin/')?'admin_forbidden':'email_verification_required');
    assert.equal(r.queries.length,0);
  }
  for(const claims of [{email_verified:undefined},{email_verified:'true'},{email_verified:true,email:''}]){
    assert.equal((await worker.fetch(await restrictedRequest('/api/admin/members','GET',null,claims),r.env)).status,403);
  }
  assert.equal((await worker.fetch(authenticatedRequest('/api/admin/unknown'),r.env)).status,404);
});
test('unverified account can edit its own profile, garage and draft, then unlock the club with a refreshed token',async t=>{
  const r=createRuntime({status:'active'});t.after(()=>r.database.close());
  const call=async(...args)=>worker.fetch(await restrictedRequest(...args),r.env);
  for(const path of ['/api/me','/api/planner-draft','/api/navigation-state','/api/cars','/api/gallery/mine','/api/reservations/current'])
    assert.equal((await call(path)).status,200,path);
  const updated=await call('/api/bootstrap','POST',{name:'My profile',email_verified:true,role:'admin'});
  assert.equal(updated.status,200);assert.equal((await updated.json()).member.emailVerified,false);
  const car=await call('/api/cars','POST',{model:'325i',body:'Sedan'});assert.equal(car.status,201);
  assert.equal((await (await call('/api/cars')).json()).cars.length,1);
  r.database.exec("INSERT INTO events(id,year,title) VALUES('united-2027',2027,'United 2027')");
  const draft={version:1,draftId:crypto.randomUUID(),source:'weekend-planner',eventYear:2027,eventId:'united-2027',
    createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),
    arrival:'Pátek',departure:'Neděle',nights:2,attendanceType:'full_weekend',accommodation:'Chatka',
    accommodationOptionId:'cabin',accommodationUnits:1,crew:2,showShine:'Možná'};
  const saved=await call('/api/planner-draft','PUT',{draft,memberId:'other'});
  assert.equal(saved.status,200);assert.equal((await saved.json()).accepted,true);
  assert.equal((await (await call('/api/planner-draft')).json()).draft.draftId,draft.draftId);
  assert.equal(r.database.prepare('SELECT member_id FROM member_planner_drafts').get().member_id,memberId);
  assert.equal(r.database.prepare('SELECT count(*) n FROM reservations').get().n,0);
  assert.equal((await call('/api/me/verification-email','POST')).status,200);
  assert.equal((await call('/api/united-club')).status,403);
  assert.equal((await worker.fetch(authenticatedRequest('/api/me'),r.env)).status,200);
  assert.equal((await worker.fetch(authenticatedRequest('/api/united-club'),r.env)).status,200);
  assert.equal((await call('/api/united-club')).status,403);
});
test('new profile requires a single-use Turnstile pass tied to verified response, network and Firebase address',async t=>{
  const r=createRuntime();t.after(()=>r.database.close());
  const env={...r.env,TURNSTILE_SITE_KEY:'fixture',TURNSTILE_SECRET:'private-test'};
  const ip='192.0.2.17',email='phase1b@example.test';
  const check=async(token,recipient=email)=>worker.fetch(new Request('https://api.e36united.cz/api/registration-check',{
    method:'POST',headers:{Origin:allowedOrigin,'Content-Type':'application/json','CF-Connecting-IP':ip},
    body:JSON.stringify({token,email:recipient})
  }),env);
  const create=async(ticket,claims={},source=ip)=>worker.fetch(await restrictedRequest('/api/bootstrap','POST',{name:'Driver',ticket},claims,source),env);
  const orig=globalThis.fetch;
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    if(url===firebaseJwksUrl)return orig(url,init);
    assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.equal(init.body.get('secret'),env.TURNSTILE_SECRET);
    const token=init.body.get('response');
    return Response.json({success:token!=='invalid',action:token==='other'?'login':'united_signup',hostname:token==='wrong'?'other.invalid':'e36united.cz'});
  });
  const publicConfig=await worker.fetch(new Request('https://api.e36united.cz/api/registration-check'),env);
  assert.deepEqual(await publicConfig.json(),{ok:true,siteKey:'fixture'});
  for(const token of ['wrong','other','invalid'])assert.equal((await check(token)).status,403);
  assert.equal((await create()).status,403);
  assert.equal((await worker.fetch(await restrictedRequest('/api/onboarding','POST',{stage:'seen'}),env)).status,403);
  assert.equal((await worker.fetch(await restrictedRequest('/api/me/verification-email','POST'),env)).status,403);
  const {ticket}=await (await check('unique-token')).json();assert.ok(ticket);
  assert.equal((await check('unique-token')).status,429);
  assert.equal((await create(ticket,{email:'other@example.invalid'})).status,403);
  assert.equal((await create(ticket,{},'192.0.2.18')).status,403);
  assert.equal(r.database.prepare('SELECT COUNT(*) n FROM members').get().n,0);
  assert.equal((await create(ticket)).status,200);
  assert.equal((await create(ticket,{sub:'another'})).status,403);
  assert.equal((await create()).status,200);
  const stale=await (await check('expiring')).json();
  r.database.exec('UPDATE registration_passes SET issued=unixepoch()-301');
  assert.equal((await create(stale.ticket,{sub:'another'})).status,403);
  assert.equal((await check('third')).status,200);
  assert.equal((await check('fourth')).status,429);
  const records=JSON.stringify(r.database.prepare('SELECT * FROM registration_passes').all());
  for(const value of [email,ip,ticket,'private-test','unique-token'])assert.ok(!records.includes(value));
  delete env.TURNSTILE_SECRET;
  assert.equal((await create(undefined,{sub:'other'})).status,503);
  assert.equal((await create()).status,200);
});
test('IP quota also applies to direct new profiles before Turnstile configuration, never to profile edits',async t=>{
  const r=createRuntime();t.after(()=>r.database.close());
  const create=async i=>worker.fetch(await restrictedRequest('/api/bootstrap','POST',{name:'Driver '+i},{sub:'m'+i,email:i+'@example.invalid',email_verified:false},'2001:db8:0:1::'+i),r.env);
  for(let i=1;i<=3;i++)assert.equal((await create(i)).status,200);
  assert.equal((await create(4)).status,429);
  assert.equal((await create(1)).status,200);
  r.database.exec('UPDATE registration_passes SET issued=unixepoch()-601');
  assert.equal((await create(4)).status,200);
  assert.equal(r.database.prepare('SELECT COUNT(*) n FROM members').get().n,4);
});
