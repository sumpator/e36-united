import {routeFio} from './domains/fio.js';
import { publicMerch,routeMerch } from './domains/merch/index.js';
import {routePrivatePoll,routePrivatePollAdmin} from './domains/private-polls.js';
import { routeArrivals } from './domains/arrivals.js';
import { claimArrival, deliverArrivalInvitations } from './domains/arrival-invitations.js';
import { listAdminMembers,getAdminMember,resolveAdminMemberQr,adminMemberMedia } from './admin/members.js';
import { runAdminCommand, getAdminOperation } from './admin/commands.js';
import { getAdminSummary } from './admin/summary.js';
import {getAdminDashboard,getAdminPreferences,saveAdminPreferences} from './admin/dashboard.js';
import { isEventJudge } from './auth/judge.js';
import {reservationMeals,kitchenMeals,mealSettings} from './domains/reservations/meals.js';
import { requireAdmin } from "./auth/admin.js";
import { verifyFirebaseRequest } from "./auth/firebase.js";
import {registrationCheck,checkNewProfile} from './auth/registration.js';
import { requiresVerifiedEmail, ACTIVE_MEMBER_STATUS, activeMemberForbidden, findMemberAuthorizationRecord, requireActiveMember } from "./auth/member.js";
import * as domain from "./domains.js";
import {saveMemberLivePreference} from './domains/members.js';
import {sendVerification} from './domains/mailing/verification.js';
import {memberMailingPreference} from './domains/mailing/preference.js';
import { isAllowedOrigin } from "./http/cors.js";
import { json } from "./http/responses.js";
import { routeAdminMailing } from "./domains/mailing/index.js";
import {publicMailingImage} from './domains/mailing/media.js';
import { getAdminFunnel, trackOnboarding, trackPlannerHandoff } from './domains/planner/funnel.js';
import { saveAttendanceNote } from './domains/club/index.js';
import { getAdminHistoryCounts } from './domains/club/history.js';
import { handleSmtp2goWebhook } from './domains/mailing/tracking.js';
import { getPreliminaryReservation, putPreliminaryReservation, cancelPreliminaryReservation, listAdminPreliminaryReservations, savePreliminarySettings } from './domains/reservations/preliminary.js';
import { createCompetitionCar, competitionCarMedia, assignLiveJudge, controlLive, createEvent, createLiveEntry, deleteProgramItem, getAdminLive, getLiveState, getMemberLive, judgePhotoMedia, liveEntryMedia, resolveLiveQr, saveJudgeScore, saveLiveVote, saveProgramItem, searchLiveMembers, setAdminLiveEnabled, setLivePresence, startLiveEntry, uploadJudgePhoto, uploadLivePhoto } from './domains/live.js';

const PROTECTED_MEMBER_EXACT_ROUTES = new Set([
  'PUT /api/me/live-preference',
  'GET /api/me/mailing-preference',
  'PUT /api/me/mailing-preference',
  'GET /api/preliminary-reservations/current',
  'PUT /api/preliminary-reservations/current',
  'DELETE /api/preliminary-reservations/current',
  "GET /api/navigation-state",
  "POST /api/planner-handoffs/claim",
  "GET /api/united-club",
  "GET /api/united-club/members",
  "GET /api/united-club/gallery-links",
  "POST /api/history/note",
  "POST /api/history/claims",
  "POST /api/history/completed",
  "GET /api/planner-draft",
  "PUT /api/planner-draft",
  "DELETE /api/planner-draft",
  "GET /api/reservations/current",
  "PUT /api/reservations/current",
  "POST /api/reservations/current/requests",
  "GET /api/cars",
  "POST /api/cars",
  "POST /api/gallery/submissions",
  "GET /api/gallery/mine",
  "GET /api/live",
  "GET /api/live/state",
  "POST /api/live/photos",
]);

const PROTECTED_MEMBER_ROUTE_PATTERNS = [
  ["GET", /^\/api\/reservations\/[^/]+\/meals$/],
  ["PUT", /^\/api\/reservations\/[^/]+\/meals$/],
  ["GET", /^\/api\/history\/evidence\/[^/]+$/],
  ["GET", /^\/api\/cars\/media\/[^/]+$/],
  ["PUT", /^\/api\/cars\/[^/]+$/],
  ["DELETE", /^\/api\/cars\/[^/]+$/],
  ["POST", /^\/api\/cars\/[^/]+\/primary$/],
  ["POST", /^\/api\/cars\/[^/]+\/photos$/],
  ["PATCH", /^\/api\/reservations\/[^/]+\/car$/],
  ["POST", /^\/api\/reservations\/[^/]+\/requests\/[^/]+\/acknowledge$/],
  ["PUT", /^\/api\/cars\/[^/]+\/photos$/],
  ["GET", /^\/api\/gallery\/mine\/media\/[^/]+$/],
  ["GET", /^\/api\/united-club\/members\/[^/]+$/],
  ["GET", /^\/api\/united-club\/members\/[^/]+\/media\/cars\/[^/]+$/],
  ["PUT", /^\/api\/live\/votes\/[^/]+$/],
  ["PUT", /^\/api\/live\/judge\/scores\/[^/]+$/],
  ["POST", /^\/api\/live\/judge\/entries\/[^/]+\/photos$/],
  ["GET", /^\/api\/live\/judge\/photos\/[^/]+$/],
  ["GET", /^\/api\/live\/entries\/[^/]+\/media$/],
];

export function isProtectedMemberRoute(method, pathname) {
  const normalizedMethod = String(method || "").toUpperCase();
  if (PROTECTED_MEMBER_EXACT_ROUTES.has(`${normalizedMethod} ${pathname}`)) return true;
  return PROTECTED_MEMBER_ROUTE_PATTERNS.some(([expectedMethod, pattern]) => expectedMethod === normalizedMethod && pattern.test(pathname));
}

export async function routeRequest({ request, env, url, origin, ctx }) {
  if(url.pathname.startsWith('/api/mailing/media/')){const image=await publicMailingImage(request,env,url,origin);if(image)return image;}
  if(url.pathname.startsWith('/api/private-polls/'))return routePrivatePoll({request,env,url,origin});
  if(request.method==='GET'&&(url.pathname==='/api/merch/catalog'||url.pathname.startsWith('/api/merch/media/'))){
    return await publicMerch(env,url,origin);
  }
  // Provider secret replaces Firebase only for this exact public POST route.
  if(url.pathname==='/api/mailing/smtp2go-webhook'&&request.method==='POST')return handleSmtp2goWebhook(request,env);
  if (url.pathname === "/api/health" && request.method === "GET") {
    const db = await env.DB.prepare("SELECT COUNT(*) AS count FROM events").first();
    return json({ ok: true, service: "e36-united-api", database: true, events: db?.count ?? 0, media: !!env.MEDIA, auth: "firebase" }, 200, origin);
  }

  // Public approved gallery feed.
  if (url.pathname === "/api/gallery/approved" && request.method === "GET") {
    return await domain.publicGalleryList(env, url, origin);
  }

  if (url.pathname === "/api/events/current" && request.method === "GET") {
    return await domain.getPublicCurrentEvent(env, origin);
  }

  const accommodationMediaMatch = url.pathname.match(/^\/api\/accommodation\/media\/([^/]+)$/);
  if (accommodationMediaMatch && request.method === "GET") {
    return await domain.publicAccommodationMedia(env, decodeURIComponent(accommodationMediaMatch[1]), url, origin);
  }
  const accommodationGalleryMediaMatch = url.pathname.match(/^\/api\/accommodation\/media\/([^/]+)\/([^/]+)$/);
  if (accommodationGalleryMediaMatch && request.method === "GET") {
    return await domain.publicAccommodationGalleryMedia(env, decodeURIComponent(accommodationGalleryMediaMatch[1]), decodeURIComponent(accommodationGalleryMediaMatch[2]), url, origin);
  }

  // Public media stream only for approved gallery submissions.
  if (url.pathname.startsWith("/api/gallery/media/") && request.method === "GET") {
    return await domain.publicGalleryMedia(env, decodeURIComponent(url.pathname.split("/").pop()), origin);
  }

  if (url.pathname.startsWith("/api/")) {
    if (!isAllowedOrigin(origin)) return json({ ok: false, error: "Origin not allowed" }, 403, origin);
    if (url.pathname === '/api/planner-handoffs' && request.method === 'POST') return trackPlannerHandoff(request,env,null,origin);

    if(url.pathname==='/api/registration-check')return registrationCheck(request,env,origin);

    const auth = await verifyFirebaseRequest(request);
    if (!auth) return json({ ok: false, authenticated: false, error: "Unauthorized" }, 401, origin);
    // Check the signed Firebase claim even for Admin, scoped judges and private poll management.
    if((!auth.email || !auth.emailVerified) && requiresVerifiedEmail(request.method,url.pathname)){
      return json({ok:false,error:url.pathname.startsWith('/api/admin/')?'admin_forbidden':'email_verification_required',message:'Nejdřív ověř e-mail v nastavení účtu.'},403,origin);
    }
    if(url.pathname==='/api/admin/private-polls'||url.pathname.startsWith('/api/admin/private-polls/'))return routePrivatePollAdmin({request,env,url,origin,auth});

    // This release is installed before the controlled LIVE table rebuild.
    // Fail closed only for LIVE until its final schema marker is committed.
    const liveRoute=/^\/api\/live(?:\/|$)/.test(url.pathname)||/^\/api\/admin\/(?:live$|events\/[^/]+\/live(?:\/|$))/.test(url.pathname);
    const arrivalWrite=request.method!=='GET'&&(/\/arrivals(?:\/|$)/.test(url.pathname)||/\/reservations(?:\/|$)/.test(url.pathname)||/^\/api\/admin\/events(?:\/|$)/.test(url.pathname));
    if(liveRoute||arrivalWrite){
      const ready=await env.DB.prepare("SELECT MAX(id='2026-09-23-live-competition-cars') readable,MAX(id='2026-09-23-live-writes-enabled') writable FROM schema_migrations WHERE id IN ('2026-09-23-live-competition-cars','2026-09-23-live-writes-enabled')").first();
      if(!ready?.readable||(request.method!=='GET'&&!ready?.writable))return json({ok:false,error:'live_schema_upgrading',message:'UNITED LIVE se právě aktualizuje. Zkus to za chvíli.'},503,origin);
    }

    // Assigned event judges can prepare Show & Shine, not enter the rest of Admin.
    const jury=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/(members|qr|start|cars|members\/[^/]+\/cars|cars\/[^/]+\/media)$/);
    if(jury&&!await requireAdmin(env,auth)){
      const eid=decodeURIComponent(jury[1]),action=jury[2];
      if(!await isEventJudge(env,auth.uid,eid))return json({ok:false,error:'judge_forbidden'},403,origin);
      if(action==='members'&&request.method==='GET'&&url.searchParams.get('discipline')==='show_shine')return searchLiveMembers(env,eid,url,origin);
      if(['qr','start'].includes(action)&&request.method==='POST'){
        const body=await request.clone().json();
        if(body.discipline!=='show_shine')return json({ok:false,error:'judge_forbidden'},403,origin);
        return action==='qr'?resolveLiveQr(request,env,eid,origin):startLiveEntry(request,env,auth,eid,origin);
      }
      if(request.method==='POST'&&(action==='cars'||/^members\//.test(action)))return createCompetitionCar(request,env,auth,eid,action==='cars'?null:decodeURIComponent(action.split('/')[1]),origin);
      if(/^cars\/.+\/media$/.test(action)){
        const id=decodeURIComponent(action.split('/')[1]);
        if(request.method==='GET')return competitionCarMedia(env,eid,id,origin);
        if(request.method==='POST')return saveCompetitionPhoto(request,env,auth,eid,id,origin);
      }
      return json({ok:false,error:'judge_forbidden'},403,origin);
    }

    if (url.pathname.startsWith("/api/admin/")) {
      const admin = await requireAdmin(env, auth);
      if (!admin) {
        return json({ ok: false, error: "admin_forbidden", message: "Nemáš oprávnění pro United Admin" }, 403, origin);
      }

      if(url.pathname==='/api/admin/fio')return routeFio({env,request,url,auth,origin});
      const mealRoute=url.pathname.match(/^\/api\/admin\/reservations\/([^/]+)\/meals$/);
      if(mealRoute && ['GET','PUT'].includes(request.method))return reservationMeals(request,env,auth.uid,mealRoute[1],true,origin);
      const menu=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/menu$/);
      if(menu && ['GET','PUT'].includes(request.method))return mealSettings(request,env,menu[1],origin);
      const kitchen=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/kitchen$/);
      if(kitchen && request.method==='GET')return kitchenMeals(env,kitchen[1],origin);
      if(url.pathname.startsWith('/api/admin/merch/'))return routeMerch({request,env,url,origin,auth,ctx},true);
      if(/^\/api\/admin\/events\/[^/]+\/arrivals(?:\/|$)/.test(url.pathname)){
        const response=await routeArrivals({request,env,url,origin,auth});
        if(response?.ok&&request.method==='POST'){
          const result=await response.clone().json();
          if(result.arrival?.id)ctx.waitUntil(deliverArrivalInvitations(env,result.arrival.id));
        }
        return response;
      }
      if(url.pathname==='/api/admin/dashboard'&&request.method==='GET')return getAdminDashboard(env,url,origin);
      if(url.pathname==='/api/admin/live'&&request.method==='GET')return getAdminLive(env,url,origin);
      if(url.pathname==='/api/admin/events'&&request.method==='POST')return createEvent(request,env,auth,origin);
      const liveEnabled=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live$/);
      if(liveEnabled&&request.method==='PUT')return setAdminLiveEnabled(request,env,auth,decodeURIComponent(liveEnabled[1]),origin);
      const liveProgram=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/program(?:\/([^/]+))?$/);
      if(liveProgram&&['POST','PUT'].includes(request.method))return saveProgramItem(request,env,auth,decodeURIComponent(liveProgram[1]),liveProgram[2]?decodeURIComponent(liveProgram[2]):null,origin);
      if(liveProgram&&request.method==='DELETE'&&liveProgram[2])return deleteProgramItem(env,decodeURIComponent(liveProgram[1]),decodeURIComponent(liveProgram[2]),origin);
      const liveJudges=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/judges$/);
      if(liveJudges&&request.method==='PUT')return assignLiveJudge(request,env,auth,decodeURIComponent(liveJudges[1]),origin);
      const liveMembers=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/members$/);
      if(liveMembers&&request.method==='GET')return searchLiveMembers(env,decodeURIComponent(liveMembers[1]),url,origin);
      const liveQr=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/qr$/);
      if(liveQr&&request.method==='POST')return resolveLiveQr(request,env,decodeURIComponent(liveQr[1]),origin);
      const livePresence=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/members\/([^/]+)\/presence$/);
      if(livePresence&&request.method==='PUT')return setLivePresence(request,env,auth,decodeURIComponent(livePresence[1]),decodeURIComponent(livePresence[2]),origin);
      const guestCarCreate=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/cars$/);
      if(guestCarCreate&&request.method==='POST')return createCompetitionCar(request,env,auth,decodeURIComponent(guestCarCreate[1]),null,origin);
      const liveCarCreate=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/members\/([^/]+)\/cars$/);
      if(liveCarCreate&&request.method==='POST')return createCompetitionCar(request,env,auth,decodeURIComponent(liveCarCreate[1]),decodeURIComponent(liveCarCreate[2]),origin);
      const liveCarMedia=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/cars\/([^/]+)\/media$/);
      if(liveCarMedia&&request.method==='GET')return competitionCarMedia(env,decodeURIComponent(liveCarMedia[1]),decodeURIComponent(liveCarMedia[2]),origin);
      if(liveCarMedia&&request.method==='POST')return saveCompetitionPhoto(request,env,auth,decodeURIComponent(liveCarMedia[1]),decodeURIComponent(liveCarMedia[2]),origin);
      const liveEntries=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/entries$/);
      if(liveEntries&&request.method==='POST')return createLiveEntry(request,env,auth,decodeURIComponent(liveEntries[1]),origin);
      const liveStart=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/start$/);
      if(liveStart&&request.method==='POST')return startLiveEntry(request,env,auth,decodeURIComponent(liveStart[1]),origin);
      const liveControl=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/live\/(show_shine|best_exhaust)\/control$/);
      if(liveControl&&request.method==='PATCH')return controlLive(request,env,auth,decodeURIComponent(liveControl[1]),liveControl[2],origin);
      if(url.pathname==='/api/admin/preliminary-reservations'&&request.method==='GET')return listAdminPreliminaryReservations(env,url,origin);
      const preliminarySettings=url.pathname.match(/^\/api\/admin\/events\/([^/]+)\/preliminary-settings$/);
      if(preliminarySettings&&request.method==='PUT')return savePreliminarySettings(request,env,auth,decodeURIComponent(preliminarySettings[1]),origin);
      if(url.pathname==='/api/admin/preferences'&&request.method==='GET')return getAdminPreferences(env,auth,origin);
      if(url.pathname==='/api/admin/preferences'&&request.method==='PUT')return saveAdminPreferences(request,env,auth,origin);
      if(url.pathname==='/api/admin/members'&&request.method==='GET')return listAdminMembers(env,url,origin);
      if(url.pathname==='/api/admin/member-qr/resolve'&&request.method==='POST')return resolveAdminMemberQr(request,env,origin);
      const memberMedia=url.pathname.match(/^\/api\/admin\/members\/([^/]+)\/media\/(cars|history|photos)\/([^/]+)(?:\/([^/]+))?$/);
      if(memberMedia&&request.method==='GET')return adminMemberMedia(env,memberMedia[1],memberMedia[2],memberMedia[3],memberMedia[4]||memberMedia[3],origin);
      const memberDetail=url.pathname.match(/^\/api\/admin\/members\/([^/]+)(?:\/(reservations|garage|photos|history|points|club|mailing|qr))?$/);
      if(memberDetail&&request.method==='GET')return getAdminMember(env,url,memberDetail[1],memberDetail[2],origin);

      const mailingResponse = await routeAdminMailing({ request, env, url, auth, origin });
      if (mailingResponse) return mailingResponse;
      if (url.pathname === '/api/admin/funnel' && request.method === 'GET') return getAdminFunnel(env,url,origin);
      if (url.pathname === '/api/admin/attention' && request.method === 'GET') return json({history:await getAdminHistoryCounts(env)},200,origin);

      const operationMatch = url.pathname.match(/^\/api\/admin\/operations\/([a-z0-9_-]{1,128})$/i);
      if (operationMatch && request.method === 'GET') return getAdminOperation(env, auth, operationMatch[1], origin);
      if (url.pathname === '/api/admin/summary' && request.method === 'GET') return getAdminSummary(env, url, origin);

      if (url.pathname === "/api/admin/overview" && request.method === "GET") {
        return getAdminSummary(env, url, origin);
      }
      if (url.pathname === "/api/admin/reservations" && request.method === "GET") {
        return await domain.getAdminReservations({ ...env, ADMIN_READ: true }, url, origin);
      }
      if (url.pathname === "/api/admin/events" && request.method === "GET") {
        return await domain.getAdminEvents({ ...env, ADMIN_READ: true }, origin);
      }
      if (url.pathname === "/api/admin/accommodation" && request.method === "GET") {
        return await domain.getAdminAccommodation({ ...env, ADMIN_READ: true }, url, origin);
      }
      if (url.pathname === "/api/admin/accommodation" && request.method === "POST") {
        let commandBody; try { commandBody = await request.clone().json(); } catch { return json({error:'invalid_json'},400,origin); }
        return runAdminCommand(request, env, auth, 'accommodation-create', commandBody?.eventId, origin, commandEnv => domain.createAdminAccommodation(request, commandEnv, auth, origin));
      }
      if (url.pathname === "/api/admin/gallery" && request.method === "GET") {
        return await domain.getAdminGallery({ ...env, ADMIN_READ: true }, origin, url);
      }
      if (url.pathname === "/api/admin/history/claims" && request.method === "GET") {
        return await domain.getAdminHistoryClaims({ ...env, ADMIN_READ: true }, url, origin);
      }

      const adminHistoryEvidenceMatch = url.pathname.match(/^\/api\/admin\/history\/evidence\/([^/]+)$/);
      if (adminHistoryEvidenceMatch && request.method === "GET") {
        return await domain.historyEvidenceMedia(env, decodeURIComponent(adminHistoryEvidenceMatch[1]), null, origin);
      }

      const adminHistoryReviewMatch = url.pathname.match(/^\/api\/admin\/history\/claims\/([^/]+)\/(attendance|sns)$/);
      if (adminHistoryReviewMatch && request.method === "PATCH") {
        const entityId = decodeURIComponent(adminHistoryReviewMatch[1]);
        const component = adminHistoryReviewMatch[2];
        return runAdminCommand(request, env, auth, 'history-' + component, entityId, origin,
          commandEnv => domain.patchAdminHistoryClaim(request, commandEnv, auth, entityId, component, origin));
      }

      const adminGalleryMediaMatch = url.pathname.match(/^\/api\/admin\/gallery\/media\/([^/]+)$/);
      if (adminGalleryMediaMatch && request.method === "GET") {
        return await domain.adminGalleryMedia(env, decodeURIComponent(adminGalleryMediaMatch[1]), origin);
      }

      const adminGalleryMatch = url.pathname.match(/^\/api\/admin\/gallery\/([^/]+)$/);
      if (adminGalleryMatch && request.method === "PATCH") {
        const entityId = decodeURIComponent(adminGalleryMatch[1]);
        return runAdminCommand(request, env, auth, 'gallery', entityId, origin, commandEnv => domain.patchAdminGallery(request, commandEnv, auth, entityId, origin));
      }

      const adminReservationPaymentMatch = url.pathname.match(/^\/api\/admin\/reservations\/([^/]+)\/payment$/);
      if (adminReservationPaymentMatch && request.method === "PATCH") {
        const entityId = decodeURIComponent(adminReservationPaymentMatch[1]);
        return runAdminCommand(request, env, auth, 'payment', entityId, origin, commandEnv => domain.patchAdminReservationPayment(request, commandEnv, auth, entityId, origin));
      }

      const adminReservationRequestMatch=url.pathname.match(/^\/api\/admin\/reservations\/([^/]+)\/requests\/([^/]+)$/);
      if(adminReservationRequestMatch&&request.method==='PATCH'){
        const reservationId=decodeURIComponent(adminReservationRequestMatch[1]),requestId=decodeURIComponent(adminReservationRequestMatch[2]);
        return runAdminCommand(request,env,auth,'reservation-request',reservationId,origin,commandEnv=>domain.reviewReservationRequest(request,commandEnv,auth,reservationId,requestId,origin));
      }

      const adminReservationMatch = url.pathname.match(/^\/api\/admin\/reservations\/([^/]+)$/);
      if (adminReservationMatch && request.method === "PATCH") {
        const entityId = decodeURIComponent(adminReservationMatch[1]);
        return runAdminCommand(request, env, auth, 'reservation', entityId, origin, commandEnv => domain.patchAdminReservation(request, commandEnv, auth, entityId, origin));
      }

      const adminEventMatch = url.pathname.match(/^\/api\/admin\/events\/([^/]+)$/);
      if (adminEventMatch && request.method === "PATCH") {
        const entityId = decodeURIComponent(adminEventMatch[1]);
        return runAdminCommand(request, env, auth, 'event', entityId, origin, commandEnv => domain.patchAdminEvent(request, commandEnv, auth, entityId, origin));
      }

      const adminAccommodationMatch = url.pathname.match(/^\/api\/admin\/accommodation\/([^/]+)$/);
      if (adminAccommodationMatch && request.method === "PATCH") {
        const entityId = decodeURIComponent(adminAccommodationMatch[1]);
        return runAdminCommand(request, env, auth, 'accommodation', entityId, origin, commandEnv => domain.patchAdminAccommodation(request, commandEnv, auth, entityId, origin));
      }

      const adminAccommodationPhotoMatch = url.pathname.match(/^\/api\/admin\/accommodation\/([^/]+)\/photo$/);
      if (adminAccommodationPhotoMatch && request.method === "PUT") {
        return await domain.putAdminAccommodationPhoto(request, env, auth, decodeURIComponent(adminAccommodationPhotoMatch[1]), origin);
      }
      if (adminAccommodationPhotoMatch && request.method === "DELETE") {
        return await domain.deleteAdminAccommodationPhoto(env, auth, decodeURIComponent(adminAccommodationPhotoMatch[1]), origin);
      }
      const adminAccommodationGalleryMatch = url.pathname.match(/^\/api\/admin\/accommodation\/([^/]+)\/photos(?:\/([^/]+))?$/);
      if (adminAccommodationGalleryMatch && request.method === "POST" && !adminAccommodationGalleryMatch[2]) {
        return await domain.postAdminAccommodationGalleryPhoto(request, env, auth, decodeURIComponent(adminAccommodationGalleryMatch[1]), origin);
      }
      if (adminAccommodationGalleryMatch && request.method === "DELETE" && adminAccommodationGalleryMatch[2]) {
        return await domain.deleteAdminAccommodationGalleryPhoto(env, auth, decodeURIComponent(adminAccommodationGalleryMatch[1]), decodeURIComponent(adminAccommodationGalleryMatch[2]), origin);
      }
      if (adminAccommodationGalleryMatch && request.method === "PATCH" && adminAccommodationGalleryMatch[2]) {
        return await domain.patchAdminAccommodationGalleryPhoto(request, env, auth, decodeURIComponent(adminAccommodationGalleryMatch[1]), decodeURIComponent(adminAccommodationGalleryMatch[2]), origin);
      }

      return json({ ok: false, error: "not_found", message: "Admin endpoint neexistuje." }, 404, origin);
    }

    // Only admitted profiles can initiate delivery or persist onboarding activity.
    if (url.pathname === '/api/me/verification-email' && request.method === 'POST') {
      const member = await findMemberAuthorizationRecord(env, auth);
      if (member?.status !== ACTIVE_MEMBER_STATUS) return activeMemberForbidden(origin);
      return sendVerification(request,env,auth,origin);
    }
    if (url.pathname === "/api/bootstrap" && request.method === "POST") {
      const member = await findMemberAuthorizationRecord(env, auth);
      if (member && member.status !== ACTIVE_MEMBER_STATUS) return activeMemberForbidden(origin);
      if(!member){
        const rejected=await checkNewProfile(request,env,auth,origin);
        if(rejected)return rejected;
      }
      auth.member = member;
      return await domain.bootstrapMember(request, env, auth, origin);
    }
    if (url.pathname === "/api/me" && request.method === "GET") return await domain.getMember(env, auth, origin);
    if (url.pathname === '/api/onboarding' && request.method === 'POST') {
      if(!await requireActiveMember(env,auth))return activeMemberForbidden(origin);
      return trackOnboarding(request,env,auth,origin);
    }

    if (isProtectedMemberRoute(request.method, url.pathname)) {
      const member = await requireActiveMember(env, auth);
      if (!member) return activeMemberForbidden(origin);
      auth.member = member;
    }

    if(url.pathname==='/api/me/live-preference'&&request.method==='PUT')return saveMemberLivePreference(request,env,auth,origin);
    if(url.pathname==='/api/me/mailing-preference'&&['GET','PUT'].includes(request.method))return memberMailingPreference(request,env,auth,origin);
    if(url.pathname.startsWith('/api/merch/'))return routeMerch({request,env,url,origin,auth,ctx});
    if(url.pathname==='/api/preliminary-reservations/current'){
      if(request.method==='GET')return getPreliminaryReservation(env,auth,origin);
      if(request.method==='PUT')return putPreliminaryReservation(request,env,auth,origin);
      if(request.method==='DELETE')return cancelPreliminaryReservation(request,env,auth,origin);
    }
    if(url.pathname==='/api/live'&&request.method==='GET')return getMemberLive(env,auth,origin);
    if(url.pathname==='/api/live/state'&&request.method==='GET')return getLiveState(env,auth,url,origin);
    if(url.pathname==='/api/live/photos'&&request.method==='POST')return uploadLivePhoto(request,env,auth,origin);
    const liveVote=url.pathname.match(/^\/api\/live\/votes\/([^/]+)$/);
    if(liveVote&&request.method==='PUT')return saveLiveVote(request,env,auth,decodeURIComponent(liveVote[1]),origin);
    const liveJudgeScore=url.pathname.match(/^\/api\/live\/judge\/scores\/([^/]+)$/);
    if(liveJudgeScore&&request.method==='PUT')return saveJudgeScore(request,env,auth,decodeURIComponent(liveJudgeScore[1]),origin);
    const liveJudgeClose=url.pathname.match(/^\/api\/live\/judge\/entries\/([^/]+)\/close$/);
    if(liveJudgeClose&&request.method==='POST')return closeLiveEntry(request,env,auth,decodeURIComponent(liveJudgeClose[1]),origin);
    const liveJudgeUpload=url.pathname.match(/^\/api\/live\/judge\/entries\/([^/]+)\/photos$/);
    if(liveJudgeUpload&&request.method==='POST')return uploadJudgePhoto(request,env,auth,decodeURIComponent(liveJudgeUpload[1]),origin);
    const liveJudgeMedia=url.pathname.match(/^\/api\/live\/judge\/photos\/([^/]+)$/);
    if(liveJudgeMedia&&request.method==='GET')return judgePhotoMedia(env,auth,decodeURIComponent(liveJudgeMedia[1]),origin);
    const liveEntryPhoto=url.pathname.match(/^\/api\/live\/entries\/([^/]+)\/media$/);
    if(liveEntryPhoto&&request.method==='GET')return liveEntryMedia(env,auth,decodeURIComponent(liveEntryPhoto[1]),origin);
    if (url.pathname === "/api/navigation-state" && request.method === "GET") return await domain.getMemberNavigationState(env, auth, origin);
    if (url.pathname === '/api/planner-handoffs/claim' && request.method === 'POST') return trackPlannerHandoff(request,env,auth,origin);
    if (url.pathname === "/api/united-club" && request.method === "GET") return await domain.getUnitedClub(env, auth, origin);
    if (url.pathname === '/api/united-club/gallery-links' && request.method === 'GET') return await domain.getClubGalleryLinks(env, url, origin);
    const clubMemberMediaMatch = url.pathname.match(/^\/api\/united-club\/members\/([^/]+)\/media\/cars\/([^/]+)$/);
    if (clubMemberMediaMatch && request.method === 'GET') return await domain.clubMemberCarMedia(env, auth,
      decodeURIComponent(clubMemberMediaMatch[1]), decodeURIComponent(clubMemberMediaMatch[2]), origin);
    if(url.pathname==='/api/united-club/members'&&request.method==='GET')return await domain.getClubMembers(env,auth,url,origin);
    const clubMemberProfileMatch = url.pathname.match(/^\/api\/united-club\/members\/([^/]+)$/);
    if (clubMemberProfileMatch && request.method === 'GET') return await domain.getClubMemberProfile(env, auth, decodeURIComponent(clubMemberProfileMatch[1]), origin);
    if (url.pathname === "/api/history/note" && request.method === "POST") return saveAttendanceNote(request,env,auth,origin);
    if (url.pathname === "/api/history/claims" && request.method === "POST") return await domain.submitHistoryClaim(request, env, auth, origin);
    if (url.pathname === "/api/history/completed" && request.method === "POST") return await domain.completeMemberHistory(env, auth, origin);
    const memberHistoryEvidenceMatch = url.pathname.match(/^\/api\/history\/evidence\/([^/]+)$/);
    if (memberHistoryEvidenceMatch && request.method === "GET") {
      return await domain.historyEvidenceMedia(env, decodeURIComponent(memberHistoryEvidenceMatch[1]), auth.uid, origin);
    }
    if (url.pathname === "/api/planner-draft" && request.method === "GET") return await domain.getPlannerDraft(env, auth, origin);
    if (url.pathname === "/api/planner-draft" && request.method === "PUT") return await domain.putPlannerDraft(request, env, auth, origin);
    if (url.pathname === "/api/planner-draft" && request.method === "DELETE") return await domain.deletePlannerDraft(env, auth, url, origin);

    const mealRoute=url.pathname.match(/^\/api\/reservations\/([^/]+)\/meals$/);
    if(mealRoute && ['GET','PUT'].includes(request.method))return reservationMeals(request,env,auth.uid,mealRoute[1],false,origin);
    if (url.pathname === "/api/reservations/current" && request.method === "GET") return await domain.getCurrentReservation(env, auth, origin,url.searchParams.get('reservation'));
    if (url.pathname === "/api/reservations/current" && request.method === "PUT") return await domain.putCurrentReservation(request, env, auth, origin);
    if (url.pathname === "/api/reservations/current/requests" && request.method === "POST") {
      let body;try{body=await request.clone().json()}catch{return json({ok:false,error:'invalid_json',message:'Požadavek nemá platný JSON.'},400,origin)}
      return domain.submitReservationRequest(request,env,auth,body?.reservationId,origin);
    }
    const reservationCarMatch=url.pathname.match(/^\/api\/reservations\/([^/]+)\/car$/);
    if(reservationCarMatch&&request.method==='PATCH')return domain.updateReservationCar(request,env,auth,decodeURIComponent(reservationCarMatch[1]),origin);
    const reservationRequestAcknowledgementMatch=url.pathname.match(/^\/api\/reservations\/([^/]+)\/requests\/([^/]+)\/acknowledge$/);
    if(reservationRequestAcknowledgementMatch&&request.method==='POST')return domain.acknowledgeReservationRequest(env,auth,
      decodeURIComponent(reservationRequestAcknowledgementMatch[1]),decodeURIComponent(reservationRequestAcknowledgementMatch[2]),origin);

    if (url.pathname === '/api/arrivals/claim' && request.method === 'POST') return claimArrival(request,env,auth,origin);
    if (url.pathname === "/api/cars" && request.method === "GET") return await domain.listCars(env, auth, origin);
    if (url.pathname === "/api/cars" && request.method === "POST") return await domain.createCar(request, env, auth, origin);

    if (url.pathname.startsWith("/api/cars/media/") && request.method === "GET") {
      return await domain.privateCarMedia(env, auth, decodeURIComponent(url.pathname.split("/").pop()), origin);
    }

    const carMatch = url.pathname.match(/^\/api\/cars\/([^/]+)$/);
    if (carMatch && request.method === "PUT") return await domain.updateCar(request, env, auth, decodeURIComponent(carMatch[1]), origin);
    if (carMatch && request.method === "DELETE") return await domain.deleteCar(env, auth, decodeURIComponent(carMatch[1]), origin);

    const primaryMatch = url.pathname.match(/^\/api\/cars\/([^/]+)\/primary$/);
    if (primaryMatch && request.method === "POST") return await domain.setPrimaryCar(env, auth, decodeURIComponent(primaryMatch[1]), origin);

    const photoMatch = url.pathname.match(/^\/api\/cars\/([^/]+)\/photos$/);
    if (photoMatch && request.method === "POST") return await domain.uploadCarPhoto(request, env, auth, decodeURIComponent(photoMatch[1]), origin);
    if (photoMatch && request.method === "PUT") return await domain.replaceCarPhoto(request, env, auth, decodeURIComponent(photoMatch[1]), origin);

    if (url.pathname === "/api/gallery/submissions" && request.method === "POST") return await domain.uploadGallerySubmission(request, env, auth, origin);
    if (url.pathname === "/api/gallery/mine" && request.method === "GET") return await domain.listMyGallery(env, auth, url, origin);
    const memberGalleryMediaMatch = url.pathname.match(/^\/api\/gallery\/mine\/media\/([^/]+)$/);
    if (memberGalleryMediaMatch && request.method === "GET") return await domain.privateMemberGalleryMedia(env, auth, decodeURIComponent(memberGalleryMediaMatch[1]), origin);
  }

  return json({ ok: true, service: "E36 United API" }, 200, origin);
}
import { closeLiveEntry, saveCompetitionPhoto } from './domains/live.js';
