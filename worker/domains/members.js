import { memberQrInsert } from '../admin/member-qr.js';
import { json } from "../http/responses.js";
import { clean } from "../utils/text.js";
import { profilePointStatement } from "./club/points.js";
import { markProfileCompletion } from './planner/funnel.js';

async function bootstrapMember(request, env, auth, origin) {
  if (!auth.email) return json({ ok: false, error: "Firebase account has no email" }, 400, origin);
  let body = {};
  try { body = await request.json(); } catch {}
  const name = clean(body.name || auth.name || auth.email.split("@")[0]);
  const nickname = clean(body.nickname || "");
  const phone = clean(body.phone || "");
  const hideOnClubProvided = Object.prototype.hasOwnProperty.call(body, 'hideOnClub');
  const hideOnClub = body.hideOnClub === true ? 1 : 0;
  if (name.length < 2 || name.length > 80) return json({ ok: false, error: "Invalid name" }, 400, origin);
  if (nickname.length > 40) return json({ ok: false, error: "Invalid nickname" }, 400, origin);
  if (phone.length > 30) return json({ ok: false, error: "Invalid phone" }, 400, origin);

  const existing = auth.member === undefined
    ? await env.DB.prepare("SELECT id, member_code FROM members WHERE id = ? LIMIT 1").bind(auth.uid).first()
    : auth.member;
  const memberCode = existing?.member_code || await createMemberCode(auth.uid);

  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO members (id, member_code, email, name, nickname, phone, role, status, email_verified, hide_on_club, last_login_at, email_claim_iat)
      VALUES (?, ?, ?, ?, ?, ?, 'member', 'active', ?, ?, CURRENT_TIMESTAMP, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        nickname = excluded.nickname,
        phone = excluded.phone,
        hide_on_club = CASE WHEN ? THEN excluded.hide_on_club ELSE members.hide_on_club END,
        updated_at = CURRENT_TIMESTAMP,
        last_login_at = CURRENT_TIMESTAMP
    `).bind(auth.uid, memberCode, auth.email.toLowerCase(), name, nickname || null, phone || null, auth.emailVerified ? 1 : 0, hideOnClub, auth.issuedAt ?? 0, hideOnClubProvided ? 1 : 0),
    ...(!existing ? [memberQrInsert(env, auth.uid)] : []),
    profilePointStatement(env, auth.uid),
  ]);

  await markProfileCompletion(env, auth.uid);
  return await getMember(env, auth, origin);
}

async function getMember(env, auth, origin) {
  const read = () => env.DB.prepare(`
    SELECT id, member_code, email, name, nickname, phone, role, status, email_verified, email_claim_iat, hide_on_club, show_program_live, created_at, updated_at,
      (SELECT token FROM member_qr_identities WHERE member_id = members.id) AS qr_token
    FROM members WHERE id = ? LIMIT 1
  `).bind(auth.uid).first();

  let member = await read();
  if (!member) {
    return json({ ok: true, authenticated: true, profileExists: false, registrationCheck: Boolean(env.TURNSTILE_SITE_KEY||env.TURNSTILE_SECRET), firebase: { uid: auth.uid, email: auth.email, emailVerified: auth.emailVerified, name: auth.name || "" } }, 200, origin);
  }

  // Only a newer signed claim can replace a verified address. Two tokens may
  // be minted in the same second. For that address prefer positive verification.
  const email=auth.email?.toLowerCase(), iat=auth.issuedAt ?? 0, verified=auth.emailVerified ? 1 : 0;
  if (email && (iat > member.email_claim_iat ||
      (iat === member.email_claim_iat && email === member.email.toLowerCase() && verified && !member.email_verified))) {
    await env.DB.prepare(`UPDATE members SET
      updated_at=CASE WHEN email<>? OR email_verified<>? THEN CURRENT_TIMESTAMP ELSE updated_at END,
      email=?,email_verified=?,email_claim_iat=?
      WHERE id=? AND (email_claim_iat<? OR
        (email_claim_iat=? AND lower(email)=? AND email_verified=0 AND ?=1))`)
      .bind(email,verified,email,verified,iat,auth.uid,iat,iat,email,verified).run();
    member=await read();
    if(!member)return json({ok:false,error:'member_not_found'},404,origin);
  }

  return json({ ok: true, authenticated: true, profileExists: true, member: publicMember(member) }, 200, origin);
}

async function createMemberCode(uid) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid));
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 10).toUpperCase();
  return `EU-${hex}`;
}

function publicMember(member) {
  return {
    id: member.id,
    memberCode: member.member_code,
    qrPayload: member.qr_token ? `E36U1:${member.qr_token}` : null,
    email: member.email,
    name: member.name,
    nickname: member.nickname || "",
    phone: member.phone || "",
    role: member.role,
    status: member.status,
    emailVerified: !!member.email_verified,
    hideOnClub: !!member.hide_on_club,
    showProgramLive: member.show_program_live === 1,
    createdAt: member.created_at,
    updatedAt: member.updated_at,
  };
}

export { bootstrapMember, getMember };

export async function saveMemberLivePreference(request,env,auth,origin){
  let body;try{body=await request.json()}catch{return json({error:'invalid_preference'},400,origin)}
  if(!body||typeof body.showProgramLive!=='boolean'||Object.keys(body).length!==1)return json({error:'invalid_preference'},400,origin);
  const result=await env.DB.prepare('UPDATE members SET show_program_live=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status=\'active\'').bind(body.showProgramLive?1:0,auth.uid).run();
  if(!result.meta?.changes)return json({error:'active_member_required'},403,origin);
  return json({ok:true,showProgramLive:body.showProgramLive},200,origin);
}
