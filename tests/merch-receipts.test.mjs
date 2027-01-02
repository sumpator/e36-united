import test from 'node:test';
import assert from 'node:assert/strict';
import {merchRuntime} from './helpers/merch-runtime.mjs';
import {changeOrder} from '../worker/domains/merch/service.js';
import {deliverTransactionalEmails} from '../worker/domains/mailing/transactional.js';

async function setup(t){
 const r=await merchRuntime();t.after(r.close);
 r.db.exec("UPDATE transactional_email_control SET enabled=1");
 const order=await r.order(),messages=[];
 const transport={async sendBatch(batch){messages.push(...batch);return {emailIds:['isolated-'+messages.length]}}};
 async function send(key){
  const row=r.db.prepare('select id from email_outbox where template_key=? and entity_id=?').get(key,order.id);
  await deliverTransactionalEmails(r.env,{id:row.id,transport});
 }
 return {...r,order,messages,send};
}
test('confirmation keeps the exact documents accepted at checkout after shop settings change',async t=>{
 const {db,order,send,messages}=await setup(t);
 db.exec("UPDATE merch_config SET data=json_set(data,'$.documents.terms','NEW TERMS','$.termsVersion','NEW VERSION')");
 await send('merch_confirmation');
 assert.equal(messages.length,1);
 for(const body of [messages[0].html_body,messages[0].text_body]){
  assert.ok(body.includes(order.snapshot.termsVersion));
  for(const value of Object.values(order.snapshot.documents))assert.ok(body.includes(value));
  assert.doesNotMatch(body,/NEW TERMS|NEW VERSION/);
 }
});
test('withdrawal receipt includes the declaration once even after a quick resolution and has no payment request',async t=>{
 const {env,order,send,messages}=await setup(t);
 const reason='Prosím potvrďte. <b>Vrácení</b>';
 const submitted=await changeOrder(env,'member',order.id,{action:'withdraw',reason,revision:order.revision,operationKey:'req1'},false);
 const request=submitted.state.requests[0];
 await changeOrder(env,'admin',order.id,{action:'resolve-request',reason:'Interní vyřízení',requestId:request.id,revision:submitted.revision,operationKey:'res1'},true);
 await send('merch_withdraw');await send('merch_withdraw');
 assert.equal(messages.length,1);
 const [msg]=messages;
 assert.deepEqual(msg.to,[order.snapshot.address.email]);
 assert.ok(msg.text_body.includes(reason));
 assert.ok(msg.html_body.includes('&lt;b&gt;Vrácení&lt;/b&gt;'));
 assert.doesNotMatch(msg.html_body,/<b>Vrácení/);
 for(const body of [msg.html_body,msg.text_body]){
  for(const value of [request.at,order.number,order.snapshot.address.email,order.snapshot.address.name,'Odstupuji od smlouvy'])assert.ok(body.includes(value));
  assert.doesNotMatch(body,/Variabilní symbol|Zbývá|Uhraď|Interní vyřízení/);
 }
});
