import { json } from "../http/responses.js";

export const ACTIVE_MEMBER_STATUS = "active";

export async function findMemberAuthorizationRecord(env, auth) {
  return await env.DB.prepare(`
    SELECT id, member_code, role, status
    FROM members
    WHERE id = ?
    LIMIT 1
  `).bind(auth.uid).first();
}

export async function requireActiveMember(env, auth) {
  const member = await findMemberAuthorizationRecord(env, auth);
  return member?.status === ACTIVE_MEMBER_STATUS ? member : null;
}

export function activeMemberForbidden(origin) {
  return json({
    ok: false,
    error: "active_member_required",
    message: "Aktivní členství je vyžadováno.",
  }, 403, origin);
}

// Default deny for any new authenticated API. Only the owner's profile, garage,
// read-only personal records and non-binding drafts are available before verification.
const personalRoutes=new Set([
  'GET /api/me','POST /api/bootstrap','POST /api/onboarding','POST /api/me/verification-email',
  'GET /api/navigation-state','PUT /api/me/live-preference',
  'GET /api/cars','POST /api/cars','GET /api/gallery/mine',
  'GET /api/reservations/current','GET /api/preliminary-reservations/current',
  'POST /api/planner-handoffs/claim','GET /api/planner-draft','PUT /api/planner-draft','DELETE /api/planner-draft',
  'GET /api/merch/address','PUT /api/merch/address','GET /api/merch/orders'
]);
export function requiresVerifiedEmail(method,path){
  if(personalRoutes.has(method+' '+path))return false;
  if(method==='GET'&&/^\/api\/(cars\/media|gallery\/mine\/media|merch\/orders)\/[^/]+$/.test(path))return false;
  if(method==='POST'&&/^\/api\/cars\/[^/]+\/primary$/.test(path))return false;
  if((method==='PUT'||method==='DELETE')&&/^\/api\/cars\/[^/]+$/.test(path))return false;
  return true;
}
