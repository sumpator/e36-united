import {firebaseConfig} from '../../../firebase-config.js';
import {json} from '../../http/responses.js';
import {createSmtp2goAdapter,senderConfig} from './provider/smtp2go.js';
import {transactionalTransportState} from './transactional.js';

const project='https://identitytoolkit.googleapis.com/v1/projects/'+firebaseConfig.projectId;
const account='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(firebaseConfig.apiKey);
const codePattern=/^[A-Za-z0-9_-]{6,1024}$/;
const action='https://e36united.cz/overeni#mode=verifyEmail&oobCode=';

export function verificationMessage(code) {
  if(typeof code!=='string'||!codePattern.test(code))throw new Error('invalid_verification_code');
  const link=action+code;
  return {
    subject:'Ověř svůj e-mail pro E36 United',
    text_body:'Můj United\n\nPotvrď, že tahle e-mailová adresa patří tobě.\n\nOvěřit e-mail\n'+link+
      '\n\nPokud sis o ověření neřekl, zprávu můžeš ignorovat.\nE36 United',
    html_body:`<!doctype html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ověření e-mailu | E36 United</title></head>
<body style="margin:0;padding:0;background:#edf3f9;font-family:Arial,Helvetica,sans-serif;color:#101c2c">
<div style="display:none;max-height:0;overflow:hidden">Potvrď svou adresu pro přístup do Můj United.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#edf3f9">
<tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:500px;background:#fff;border:1px solid #d5e0eb;border-radius:22px">
<tr><td style="padding:22px 26px;border-bottom:1px solid #d5e0eb">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="56"><img src="https://e36united.cz/apple-touch-icon.png" width="44" height="44" style="display:block;border:0;border-radius:50%" alt=""></td>
<td style="color:#101c2c;font-size:21px;font-weight:900;letter-spacing:-1px">E36 UNITED</td>
</tr></table></td></tr>
<tr><td style="padding:30px 26px 26px">
<div style="color:#0667bd;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:2px">MŮJ UNITED</div>
<h1 style="font-size:32px;line-height:36px;color:#101c2c;letter-spacing:-1.3px;margin:12px 0">Ověř svůj e-mail</h1>
<p style="font-size:16px;line-height:24px;color:#465769;margin:0 0 24px">Potvrď, že tahle adresa patří tobě.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#0667bd" align="center" style="border-radius:12px;mso-padding-alt:16px 14px">
<a href="${link.replace('&','&amp;')}" data-no-track style="display:block;color:#ffffff;text-decoration:none;padding:16px 14px;font-size:17px;font-weight:bold;line-height:22px">Ověřit e-mail</a>
</td></tr></table>
<p style="margin:24px 0 0;color:#536578;font-size:14px;line-height:21px">Pokud sis o ověření neřekl, zprávu můžeš ignorovat.</p>
</td></tr></table></td></tr></table></body></html>`
  };
}

async function digest(value) {
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}

// Reserve before generating a code. A single conditional INSERT also covers requests
// from other tabs and devices. Only short-lived digests go into this table.
async function reserve(env,uid,email,ip) {
  const [member,recipient,source]=await Promise.all([digest(uid),digest(email),digest(ip||uid)]);
  const [,slot]=await env.DB.batch([
    env.DB.prepare("DELETE FROM verification_mail_attempts WHERE created_at<=unixepoch()-86400"),
    env.DB.prepare(`INSERT INTO verification_mail_attempts(member,recipient,source,created_at)
      SELECT ?,?,?,unixepoch() WHERE
      NOT EXISTS(SELECT 1 FROM verification_mail_attempts WHERE (member=? OR recipient=?) AND created_at>unixepoch()-60)
      AND (SELECT count(*) FROM verification_mail_attempts WHERE (member=? OR recipient=?) AND created_at>unixepoch()-3600)<5
      AND (SELECT count(*) FROM verification_mail_attempts WHERE source=? AND created_at>unixepoch()-3600)<30
      AND (SELECT count(*) FROM verification_mail_attempts)<200`)
      .bind(member,recipient,source,member,recipient,member,recipient,source)
  ]);
  return slot.meta.changes===1;
}

const post=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),
  redirect:'error',signal:AbortSignal.timeout(8000)});

// A POST can have a readable body even when zero bytes were sent. Check the
// bytes without buffering a payload or trusting a zero Content-Length.
async function emptyVerificationRequest(request) {
  if(new URL(request.url).search || request.bodyUsed)return false;
  const length=request.headers.get('Content-Length');
  if(length!==null && length!=='0')return false;
  if(request.body===null)return true;
  if(request.body.locked)return false;
  const reader=request.body.getReader();
  try {
    for(;;) {
      const {done,value}=await reader.read();
      if(done)return true;
      if(value.byteLength) {
        void reader.cancel().catch(()=>{});
        return false;
      }
    }
  } catch {
    return false;
  } finally {
    reader.releaseLock();
  }
}

export async function sendVerification(request,env,auth,origin,{fetchImpl=fetch}={}) {
  const reply=delivery=>json({ok:true,delivery},200,origin);
  const reject=(error,status)=>json({ok:false,error},status,origin);
  // No caller-supplied recipient, URL or action type. Auth is from verifyFirebaseRequest.
  if(!await emptyVerificationRequest(request))return reject('unexpected_parameters',400);
  const email=auth.email?.toLowerCase();
  if(!auth.uid||!email||email.length>254||!/^[^\s<>,;:"@]+@[^\s<>,;:"@]+$/.test(email))return reject('invalid_identity',403);
  if(auth.emailVerified)return reply('verified');
  if(!env.FIREBASE_LINKS||!env.SMTP2GO_TRANSACTIONAL_API_KEY||!(await transactionalTransportState(env)).enabled)return reply('firebase');
  const sender=senderConfig(env);
  if(sender.sender!=='E36 United <info@e36united.cz>'||sender.replyTo!==sender.email)return reply('firebase');
  let submitted=false;
  try {
    const blocked=await env.DB.prepare(`SELECT 1 FROM mailing_contacts WHERE normalized_email=? AND
      (deliverability_status IN ('hard_bounce','blocked') OR suppression_status IN ('hard_bounce','blocked','manually_suppressed'))
      UNION ALL SELECT 1 FROM email_outbox o JOIN transactional_email_events e ON e.outbox_id=o.id
      WHERE lower(o.recipient_email)=? AND e.event_type IN ('hard_bounce','blocked') LIMIT 1`).bind(email,email).first();
    if(blocked)return reject('address_blocked',409);
    if(!await reserve(env,auth.uid,email,request.headers.get('CF-Connecting-IP')))return reject('verification_limited',429);

    // Check current ownership as well as the signed snapshot. No admin read permission.
    const idToken=request.headers.get('Authorization')?.slice(7).trim();
    if(!idToken)return reject('invalid_identity',401);
    const lookup=await fetchImpl(account,post({idToken}));
    if(!lookup.ok)return lookup.status>=500?reply('firebase'):reject('invalid_identity',401);
    const {users}=await lookup.json();
    if(users?.length!==1||users[0].localId!==auth.uid||users[0].email?.toLowerCase()!==email||users[0].disabled)
      return reject('identity_changed',409);
    if(users[0].emailVerified)return reply('verified');
    const result=await env.FIREBASE_LINKS.fetch(project+'/accounts:sendOobCode',post({
      requestType:'VERIFY_EMAIL',email,returnOobLink:true
    }));
    if(!result.ok)return reply('firebase');
    const {oobCode,oobLink}=await result.json();
    const params=oobLink?new URL(oobLink).searchParams:null;
    if(params&&params.get('mode')!=='verifyEmail')return reply('firebase');
    const message=verificationMessage(oobCode||params?.get('oobCode'));
    const provider=createSmtp2goAdapter(env,{purpose:'transactional',fetchImpl,timeoutMs:10000});
    submitted=true;
    await provider.sendBatch([{...message,sender:sender.sender,to:[email],
      custom_headers:[{header:'Reply-To',value:sender.replyTo}]}]);
    return reply('united');
  } catch {
    // Unknown SMTP outcome is not safe to resend. Never return provider errors or codes.
    return submitted?reject('verification_delivery_unknown',502):reply('firebase');
  }
}
