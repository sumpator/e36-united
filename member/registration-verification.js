// Firebase remains the authority and the sender until privileged action-link generation is configured.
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

export async function resendVerification(firebase,user,{storage,now=Date.now()}={}){
 if(!user||user.emailVerified)return {needed:false};
 try{storage??=globalThis.localStorage}catch{}
 const key='e36VerificationAttempt:'+user.uid;
 let last=0;try{last=Number(storage?.getItem(key)||0)}catch{}
 const pending=resends.get(user);
 if(pending)return pending;
 if(last&&now-last<60000)return {needed:true,requested:false,retryAfter:Math.ceil((60000-(now-last))/1000)};
 try{storage?.setItem(key,String(now))}catch{}
 const promise=(async()=>{
  // The hosted Firebase action validates the code. Returning to the portal proves nothing.
  try{
   await firebase.sendEmailVerification(user,{url:'https://e36united.cz/member?section=account&mode=login',handleCodeInApp:false});
  }catch(error){
   // Retry only an explicit rejection of the return URL, never an ambiguous delivery.
   if(!['auth/unauthorized-continue-uri','auth/invalid-continue-uri'].includes(error?.code))throw error;
   await firebase.sendEmailVerification(user);
  }
  return {needed:true,requested:true};
 })();
 resends.set(user,promise);try{return await promise}finally{resends.delete(user)}
}
const resends=new WeakMap();
