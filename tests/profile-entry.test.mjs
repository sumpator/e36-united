import test from 'node:test';
import assert from 'node:assert/strict';
import {profileInput,recoveryProfile,checkedProfile,entryFailure} from '../member/profile-entry.js';
import {normalizeMember} from '../member/state.js';
import {bootstrapMember,getMember} from '../worker/domains/members.js';
import {memberRuntime} from './helpers/admin-member-runtime.mjs';

test('registration and unfinished profile recovery respect the actual member handler limits',async()=>{
  for(const name of [' ',' X ','x'.repeat(81)])assert.equal(profileInput(name,'').field,'name');
  assert.equal(profileInput('OK','x'.repeat(41)).field,'nickname');
  const r=memberRuntime({seed:false});
  try{
    const cases=[profileInput(' AB ',' ').body,profileInput('A'.repeat(80),'Z'.repeat(40)).body,profileInput('Ž'.repeat(80),'').body,
      ...['',' ','A','A'.repeat(81),'A'.repeat(80),'Jan Řidič'].map(displayName=>recoveryProfile({displayName,email:'private@example.invalid'}))];
    for(const [i,body] of cases.entries()){
      const user={uid:'isolated-'+i,email:'private'+i+'@example.invalid'};
      assert.ok(!JSON.stringify(body).includes('private'));
      const before=await (await getMember(r.env,user,'https://e36united.cz')).json();
      assert.equal(before.profileExists,false);assert.equal(before.firebase.uid,user.uid);
      const response=await bootstrapMember(new Request('https://example.invalid/api/bootstrap',{method:'POST',body:JSON.stringify(body)}),r.env,user,'https://e36united.cz');
      assert.equal(response.status,200);
      const profile=checkedProfile(await response.json(),user,normalizeMember);
      assert.equal(profile.id,user.uid);assert.equal(profile.name,body.name);
    }
  }finally{r.db.close()}
});

test('missing, contradictory and mismatched server identity cannot inherit the Firebase uid',()=>{
  const user={uid:'A'},member={id:'A',status:'active'};
  for(const payload of [null,{},'text',{member:{}},{member:{id:'B',status:'active'}},{member:{id:'A',status:'blocked'}},
    {ok:false,member},{authenticated:false,member},{profileExists:false,member},{member:{id:'A'}}]){
    assert.throws(()=>checkedProfile(payload,user,normalizeMember),/member_(profile_invalid|identity_mismatch|inactive)/);
  }
  assert.equal(checkedProfile({member},user,normalizeMember).id,'A');
});

test('account recovery diagnostics do not echo private details or untrusted server messages',()=>{
  for(const status of [400,401,403,429,500,502,503,undefined]){
    const secret='private@example.invalid';
    const failure=entryFailure({status,message:secret,code:secret,payload:{error:secret,message:secret}},'PROFIL');
    assert.ok(!JSON.stringify(failure).includes(secret));
    assert.equal(failure.reference,'PROFIL-'+(status||'CHYBA'));
  }
});
