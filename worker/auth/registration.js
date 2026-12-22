import {json} from '../http/responses.js';
import {readTrackingBody} from '../domains/planner/funnel.js';

const verifyUrl='https://challenges.cloudflare.com/turnstile/v0/siteverify';
const configured=env=>Boolean(env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET);
const partial=env=>Boolean(env.TURNSTILE_SITE_KEY)!==Boolean(env.TURNSTILE_SECRET);
const unavailable=origin=>json({ok:false,error:'registration_check_unavailable',message:'Kontrola registrace teď není dostupná. Zkus to za chvíli.'},503,origin);
const required=origin=>json({ok:false,error:'registration_check_required',message:'Dokonči bezpečnostní kontrolu.'},403,origin);
const limited=origin=>json({ok:false,error:'registration_limited',message:'Z této sítě vzniklo více účtů. Zkus to později.'},429,origin);
async function digest(value){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
}
function sourceFor(ip){
  if(!ip.includes(':'))return ip;
  // Group temporary IPv6 addresses by /64.
  const [head,tail]=ip.split('::');
  const pieces=head?head.split(':'):[];
  if(tail!==undefined){
    const end=tail?tail.split(':'):[];
    pieces.push(...Array(8-pieces.length-end.length).fill('0'),...end);
  }
  return pieces.slice(0,4).map(n=>Number.parseInt(n,16).toString(16)).join(':');
}
export function purgePasses(env){
  return env.DB.prepare('DELETE FROM registration_passes WHERE issued<=unixepoch()-3600');
}
async function reserve(env,ip,email,token,origin){
  const ticket=crypto.randomUUID();
  const [source,recipient,challenge,id]=await Promise.all([sourceFor(ip),email,token||ticket,ticket].map(digest));
  // One conditional insert prevents two concurrent clients consuming the final slot.
  const [,slot]=await env.DB.batch([purgePasses(env),env.DB.prepare(`INSERT INTO registration_passes(ticket,challenge,source,recipient,issued,used)
    SELECT ?,?,?,?,unixepoch(),? WHERE
      (SELECT COUNT(*) FROM registration_passes WHERE source=? AND issued>unixepoch()-600)<3
      AND (SELECT COUNT(*) FROM registration_passes WHERE source=? AND issued>unixepoch()-3600)<10
    ON CONFLICT DO NOTHING`).bind(id,challenge,source,recipient,token?0:1,source,source)]);
  if(slot.meta.changes!==1)return limited(origin);
  return token?json({ok:true,ticket},200,origin):null;
}

// A fresh account created directly through Firebase must pass the same check at bootstrap.
export async function registrationCheck(request,env,origin){
  if(partial(env))return unavailable(origin);
  if(request.method==='GET')return json({ok:true,siteKey:configured(env)?env.TURNSTILE_SITE_KEY:null},200,origin);
  const ip=request.headers.get('CF-Connecting-IP');
  if(request.method!=='POST'||!ip||!configured(env)||!origin)return required(origin);
  let body;
  try{body=await readTrackingBody(request)}catch{return required(origin)}
  const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
  const token=body.token;
  if(!email||email.length>254||!email.includes('@')||typeof token!=='string'||!token||token.length>2048)return required(origin);
  try{
    const response=await fetch(verifyUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:token,remoteip:ip})});
    if(!response.ok)return unavailable(origin);
    const result=await response.json();
    if(result.success!==true||result.action!=='united_signup'||result.hostname!==new URL(origin).hostname)return required(origin);
    return await reserve(env,ip,email,token,origin);
  }catch{return unavailable(origin)}
}

export async function checkNewProfile(request,env,auth,origin){
  const ip=request.headers.get('CF-Connecting-IP');
  if(partial(env)||!ip||!auth.email)return unavailable(origin);
  if(!configured(env))return reserve(env,ip,auth.email.toLowerCase(),null,origin);
  let body;
  try{body=await readTrackingBody(request.clone())}catch{return required(origin)}
  if(typeof body.ticket!=='string'||body.ticket.length!==36)return required(origin);
  const consumed=await env.DB.prepare(`UPDATE registration_passes SET used=1
    WHERE ticket=? AND recipient=? AND source=? AND used=0 AND issued>unixepoch()-300`)
    .bind(await digest(body.ticket),await digest(auth.email.toLowerCase()),await digest(sourceFor(ip))).run();
  return consumed.meta.changes===1?null:required(origin);
}
