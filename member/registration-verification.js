import {portalConfig} from '../firebase-config.js?v=20260924-merch2';

// The Worker takes only the signed identity. Do not retry a transport timeout
// with a different provider: the first message might already be on its way.
async function requestUnitedEmail(user) {
 const token=await user.getIdToken();
 const response=await fetch(portalConfig.apiBaseUrl+'/api/me/verification-email',{
  method:'POST',headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',
  signal:AbortSignal.timeout(30000)
 });
 if(response.status===429)throw Object.assign(new Error(),{code:'auth/too-many-requests'});
 if(!response.ok)throw new Error('verification_unavailable');
 const status=await response.json();
 if(status.ok!==true)throw new Error('verification_unavailable');
 // Older Workers use this exact response for unknown routes during rollout.
 if(status.service==='E36 United API'&&!status.delivery)return 'firebase';
 if(!['verified','firebase','united'].includes(status.delivery))throw new Error('verification_unavailable');
 return status.delivery;
}

// Called only after successful password account creation, never on login/profile edits.
const attempts=new WeakMap();
export function verifyNewPasswordAccount(firebase,user){
 if(!user||user.emailVerified||user.providerData?.length&&!user.providerData.some(p=>p.providerId==='password'))return Promise.resolve({needed:false});
 if(attempts.has(user))return attempts.get(user);
 const pending=(async()=>{
  try{return await resendVerification(firebase,user)}
  catch{return {needed:true,requested:false}} // The already-created account must not be reported as nonexistent.
 })();attempts.set(user,pending);return pending;
}

const resends=new WeakMap(), fallback=new WeakMap();
function attemptStorage(storage){
 try{return storage??globalThis.localStorage}catch{return null}
}
export function verificationWait(user,{storage,now=Date.now()}={}){
 if(!user||user.emailVerified)return 0;
 let last=fallback.get(user)||0;
 try{last=Math.max(last,Number(attemptStorage(storage)?.getItem('e36VerificationAttempt:'+user.uid))||0)}catch{}
 const elapsed=now-last;
 return last && elapsed>=0 && elapsed<60000 ? Math.ceil((60000-elapsed)/1000) : 0;
}

export async function resendVerification(firebase,user,{storage,now=Date.now()}={}){
 if(!user||user.emailVerified)return {needed:false};
 const pending=resends.get(user);
 if(pending)return pending;
 const retryAfter=verificationWait(user,{storage,now});
 if(retryAfter)return {needed:true,requested:false,retryAfter};
 const remember=()=>{
  fallback.set(user,now);
  try{attemptStorage(storage)?.setItem('e36VerificationAttempt:'+user.uid,String(now))}catch{}
 };
 const promise=(async()=>{
  if(firebase.auth)firebase.auth.languageCode='cs';
  if(firebase.auth?.currentUser===user && typeof window!=='undefined'){
   const delivery=await requestUnitedEmail(user);
   if(delivery==='verified')return {needed:false};
   if(delivery==='united'){remember();return {needed:true,requested:true}}
  }
  // Firebase's built-in delivery remains available before the custom service is ready.
  try{
   await firebase.sendEmailVerification(user,{url:'https://e36united.cz/member?section=account&mode=login',handleCodeInApp:false});
  }catch(error){
   if(!['auth/unauthorized-continue-uri','auth/invalid-continue-uri'].includes(error?.code))throw error;
   await firebase.sendEmailVerification(user);
  }
  remember();
  return {needed:true,requested:true};
 })();
 resends.set(user,promise);
 try{return await promise}
 catch(error){
  // Never resend an ambiguous delivery automatically or evade provider throttling.
  if(!error?.code||['auth/network-request-failed','auth/too-many-requests','auth/internal-error','auth/timeout'].includes(error.code))remember();
  throw error;
 }finally{resends.delete(user)}
}
