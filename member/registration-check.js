// Load the widget only when a new account needs a pass. Existing sessions never depend on it.
let sdk;
function loadWidget(){
  if(window.turnstile)return Promise.resolve(window.turnstile);
  if(!sdk)sdk=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const fail=()=>{clearTimeout(timer);sdk=null;script.remove();reject(new Error('widget_unavailable'))};
    const timer=setTimeout(fail,10000);
    script.async=true;
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload=()=>{clearTimeout(timer);if(window.turnstile)resolve(window.turnstile);else fail()};
    script.onerror=fail;
    document.head.append(script);
  });
  return sdk;
}
async function solve(sitekey){
  const widget=await loadWidget();
  const dialog=document.createElement('dialog');
  dialog.className='signup-check';
  dialog.setAttribute('aria-labelledby','signup-title');
  dialog.innerHTML='<h2 id="signup-title">Bezpečnostní kontrola</h2><div></div><button type="button" class="member-secondary">Zrušit</button>';
  document.body.append(dialog);
  dialog.showModal();
  let id;
  try{
    return await new Promise((resolve,reject)=>{
      const cancel=()=>reject(new Error('cancelled'));
      dialog.oncancel=cancel;
      dialog.querySelector('button').onclick=cancel;
      id=widget.render(dialog.querySelector('div'),{
        sitekey,action:'united_signup',language:'cs',size:'flexible',retry:'never',
        callback:resolve,'error-callback':()=>{reject(new Error('challenge_failed'));return true},
        'expired-callback':()=>reject(new Error('challenge_expired')),
        'timeout-callback':()=>reject(new Error('challenge_timeout'))
      });
    });
  }finally{
    try{if(id!==undefined)widget.remove(id)}
    finally{dialog.close();dialog.remove()}
  }
}
export async function registrationPass(base,email){
  const url=base+'/api/registration-check';
  const query=async body=>{
    const response=await fetch(url,{method:body?'POST':'GET',cache:'no-store',redirect:'error',
      signal:AbortSignal.timeout(8500),...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    const result=await response.json();
    if(response.status===429)throw new Error('registration_limited');
    if(!response.ok||result.ok!==true)throw new Error('verification_unavailable');
    return result;
  };
  const {siteKey}=await query();
  if(siteKey===null)return {};
  if(!siteKey)throw new Error('configuration_unavailable');
  const token=await solve(siteKey);
  const {ticket}=await query({email,token});
  if(!ticket)throw new Error('verification_unavailable');
  return {ticket};
}
export function checkMessage(error){
  if(error.message==='registration_limited')return 'Z této sítě vzniklo více účtů. Zkus to později.';
  if(error.message==='cancelled')return 'Kontrola byla zrušena.';
  return 'Bezpečnostní kontrola se nezdařila. Zkus to znovu.';
}
