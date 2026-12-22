import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readAction,inspectVerification} from '../member/email-action.js';

const link = query => readAction(new URL('https://e36united.cz/overeni' + query));
test('verification uses only a single paired action and code, isolated from navigation parameters',()=>{
  for (const prefix of ['?','#']) {
    assert.deepEqual(link(prefix+'mode=verifyEmail&oobCode=demo_only&continueUrl=https://example.invalid'),{code:'demo_only'});
  }
  for(const params of ['','?mode=verifyEmail#oobCode=demo_only','?mode=verifyEmail&oobCode=demo_only#mode=resetPassword',
    '?mode=verifyEmail&oobCode=demo_only&oobCode=demo_only','?mode=verifyEmail&oobCode=x%0Axyzabc','?mode=x&oobCode=demo_only']){
    assert.equal(link(params),null);
  }
  for(const mode of ['resetPassword','recoverEmail','verifyAndChangeEmail','revertSecondFactorAddition','signIn']){
    const {redirect}=link('?mode='+mode+'&oobCode=demo_only&continueUrl=https://example.invalid&apiKey=rogue');
    const target=new URL(redirect);
    assert.equal(target.origin+target.pathname,'https://e36-united.firebaseapp.com/__/auth/action');
    assert.equal(target.searchParams.get('mode'),mode);
    assert.equal(target.searchParams.get('oobCode'),'demo_only');
    assert.doesNotMatch(redirect,/rogue|example.invalid/);
  }
});

test('reject disguised non-verification actions and never refresh another profile',async()=>{
  let operation='PASSWORD_RESET',applied=0;
  const sdk={auth:{currentUser:{email:'other@example.invalid'}},
    checkActionCode:async()=>({operation,data:{email:'user@example.invalid'}}),
    applyActionCode:async()=>{applied++}};
  await assert.rejects(inspectVerification(sdk,'test-code'),{code:'auth/invalid-action-code'});
  operation='VERIFY_EMAIL';
  const check=await inspectVerification(sdk,'test-code');
  assert.equal(check.matches(),false);
  assert.equal(applied,0);
  assert.deepEqual(await Promise.all([check.confirm(),check.confirm()]),['confirmed','confirmed']);
  assert.equal(applied,1);
});

test('successful verification and profile sync are separate outcomes even if the session changes',async()=>{
  const email='test@example.invalid';
  let calls=0;
  const sdk={auth:{currentUser:{email,uid:'u',emailVerified:true,getIdToken(){calls++}}},
    checkActionCode:async()=>({operation:'VERIFY_EMAIL',data:{email:email.toUpperCase()}}),
    applyActionCode:async()=>{},reload:async()=>{sdk.auth.currentUser=null}};
  const check=await inspectVerification(sdk,'test-code');
  assert.equal(check.matches(),true);
  assert.equal(await check.confirm(),'pending');
  assert.equal(calls,0);
});
