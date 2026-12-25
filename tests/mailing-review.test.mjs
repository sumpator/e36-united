import test from 'node:test';
import assert from 'node:assert/strict';
import {mailingRuntime,contact,draft,confirmation,providerMock} from './helpers/mailing-runtime.mjs';
import {routeAdminMailing} from '../worker/domains/mailing/index.js';
import {deliveryAudience,prepareCampaign,unprepareCampaign,campaignRow,frozenRecipients} from '../worker/domains/mailing/preparation.js';
import {sendCampaign} from '../worker/domains/mailing/delivery.js';

async function fixture(t){
  const r=mailingRuntime();t.after(r.close);
  const c=await draft(r.env),origin='https://e36united.cz';
  async function call(path,body){
    const url=new URL('/api/admin/mailing/'+path,origin);
    const request=new Request(url,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
    const response=await routeAdminMailing({request,url,origin,env:r.env,auth:{uid:'admin'}});
    return response.json();
  }
  const action=(path,confirm)=>call('campaigns/'+c.id+'/'+path,confirm&&{confirmation:confirm});
  const audience=async()=>deliveryAudience(r.env,await campaignRow(r.env,c.id));
  const confirm=async()=>{
    const {review,eligible,reviewKey}=await audience();
    return {...confirmation(await campaignRow(r.env,c.id),eligible.length+review.length),reviewCount:review.length,reviewKey};
  };
  return {...r,c,action,call,confirm};
}

test('Admin review for a single campaign includes unknown contacts and members without a contact row, never refusals or blocked addresses',async t=>{
  const {db,env,c,action,call,confirm}=await fixture(t);
  contact(db,'yes');contact(db,'unsure','eligible','unknown');contact(db,'refused','eligible','no');
  for(const s of ['unsubscribed','blocked','manually_suppressed','hard_bounce'])contact(db,s,s,'unknown');
  contact(db,'undeliverable','eligible','unknown','hard_bounce');
  contact(db,'duplicate','eligible','unknown');db.exec("UPDATE mailing_contacts SET possible_duplicate=1 WHERE id='duplicate'");
  contact(db,'invalid','eligible','unknown');db.exec("UPDATE mailing_contacts SET normalized_email='invalid' WHERE id='invalid'");
  const segment={rules:[{type:'all_contacts'}]};
  const preview=await call('segments/preview',{segment,show:'review'});
  assert.equal(preview.summary.reviewCount,2);
  assert.deepEqual(preview.recipients.map(r=>r.email).sort(),['admin@example.invalid','unsure@example.invalid']);
  const only=await call('segments/preview',{segment:{rules:[{type:'mailing_eligible'}]}});
  assert.equal(only.summary.reviewCount,0);
  const {campaign}=await action('delivery');
  assert.equal(campaign.recipientCount,1);assert.equal(campaign.reviewCount,2);
  const ack=await confirm();assert.equal(campaign.reviewKey,ack.reviewKey);
  assert.equal((await action('prepare',{...ack,reviewKey:'wrong'})).error,'confirmation_required');
  assert.equal((await action('prepare',{...ack,reviewCount:1})).error,'confirmation_required');
  assert.equal((await action('prepare',ack)).ok,true);
  const {campaign:prepared}=await action('delivery');
  assert.equal(prepared.recipientCount,3);assert.equal(prepared.reviewCount,2);
  const frozen=await frozenRecipients(env,c.id);
  assert.deepEqual(frozen.map(r=>r.eligibility_status),['review_required','review_required','eligible']);
  assert.equal(JSON.parse(frozen[0].source_snapshot_json).at(-1).by,'admin');
  const provider=providerMock(),send={preparationId:prepared.preparationId,recipientCount:3};
  assert.equal((await action('send',send)).error,'confirmation_required');
  await sendCampaign(env,c.id,{...send,reviewCount:2},provider);
  assert.deepEqual(provider.calls[0][1].flatMap(e=>e.to),['admin@example.invalid','unsure@example.invalid','yes@example.invalid']);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM mailing_contacts WHERE mailing_consent_status='yes'").get().n,1);
  assert.equal(db.prepare("SELECT mailing_consent_status s FROM mailing_contacts WHERE current_member_id='admin'").get().s,'unknown');
});

test('zero opt-ins can be reviewed and sent, and starting over never retains the exception',async t=>{
  const {env,c,confirm,action}=await fixture(t);
  assert.equal((await action('prepare',confirmation(c,0))).error,'no_eligible_recipients');
  await prepareCampaign(env,c.id,await confirm(),'admin');
  await unprepareCampaign(env,c.id);
  assert.equal((await action('prepare',confirmation(c,0))).error,'no_eligible_recipients');
  const row=await prepareCampaign(env,c.id,await confirm(),'admin'),provider=providerMock();
  await sendCampaign(env,c.id,{preparationId:row.preparation_id,recipientCount:1,reviewCount:1},provider);
  assert.equal(provider.calls.length,1);
});

test('review does not follow a replacement address, even at unchanged count',async t=>{
  const {db,confirm,action}=await fixture(t);
  const ack=await confirm();db.exec("UPDATE members SET email='replacement@example.invalid'");
  assert.equal((await action('prepare',ack)).error,'confirmation_required');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mailing_contacts').get().n,0);
});

test('concurrent opt-out before preparation defeats a projected member and keeps that preference',async t=>{
  const {db,env,c,confirm}=await fixture(t);
  const ack=await confirm(),batch=env.DB.batch;
  env.DB.batch=statements=>{contact(db,'admin','unsubscribed','no');return batch(statements)};
  await assert.rejects(prepareCampaign(env,c.id,ack,'admin'),/campaign_changed/);
  assert.equal((await campaignRow(env,c.id)).status,'draft');
  assert.equal(db.prepare('SELECT mailing_consent_status s FROM mailing_contacts').get().s,'no');
});

for(const update of ["mailing_consent_status='no'","suppression_status='unsubscribed'","deliverability_status='hard_bounce'","suppression_status='blocked'"]){
  test('review cannot bypass a change during provider readiness · '+update,async t=>{
    const {db,env,c,confirm}=await fixture(t);
    const p=await prepareCampaign(env,c.id,await confirm(),'admin'),provider=providerMock();
    provider.checkReadiness=async()=>{db.exec('UPDATE mailing_contacts SET '+update);return {ready:true}};
    await assert.rejects(sendCampaign(env,c.id,{preparationId:p.preparation_id,recipientCount:1,reviewCount:1},provider),/recipients_no_longer_eligible/);
    assert.deepEqual(provider.calls,[]);
  });
}

test('neither a positive consent nor the review option transfers to a changed member address',async t=>{
  const {db,action}=await fixture(t);
  contact(db,'original');
  db.exec("UPDATE mailing_contacts SET current_member_id='admin'");
  for(const status of ['yes','unknown']){
    db.prepare("UPDATE mailing_contacts SET mailing_consent_status=?").run(status);
    const {campaign}=await action('delivery');
    assert.equal(campaign.recipientCount,0);
    assert.equal(campaign.reviewCount,0);
  }
});
