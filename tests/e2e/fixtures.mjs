import {MAILING_FIELDS} from '../../worker/domains/mailing/segment-fields.js';
import {factoryPreferences} from '../../admin/dashboard-model.js';
import {ancillaryReads} from './ancillary-fixture.mjs';
import { expect } from '@playwright/test';
import { createMailingStarterDraft, renderMailingTemplate } from '../../worker/domains/mailing/template.js';

export const MEMBER_SESSION_KEY = 'e36UnitedE2eAuthenticated';
const MEMBER_IDENTITY_KEY = 'e36UnitedE2eMemberIdentity';
const MEMBER_IDENTITY_SEED_KEY = 'e36UnitedE2eMemberIdentitySeed';
const API_BASE = 'https://api.e36united.cz';
const memberId = 'e2e-member-001';
const imageSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"><rect width="16" height="9" fill="#17334d"/></svg>';

export const accommodationOptions = [
  {
    id: 'cabin-standard',
    eventId: 'united-2026',
    name: 'Chatka Standard',
    kind: 'cabin',
    inventoryMode: 'limited',
    unitsTotal: 8,
    freeUnits: 5,
    capacityPerUnit: 4,
    unitPriceCzk: 1_200,
    personPriceCzk: 0,
    beddingFeePerPersonCzk: 120,
    cityTaxPerPersonPerNightCzk: 25,
    active: true,
    soldOut: false,
    sortOrder: 1,
    visual: {
      hasCustomPhoto: true,
      imageUrl: '/api/events/united-2026/accommodation/cabin-standard/photo?v=standard-v1',
      version: 'standard-v1',
    },
    photos: [
      { id: 'cover', role: 'cover', imageUrl: '/api/events/united-2026/accommodation/cabin-standard/photo?v=standard-v1', version: 'standard-v1' },
      { id: 'standard-2', role: 'additional', imageUrl: '/api/events/united-2026/accommodation/cabin-standard/gallery/standard-2?v=2', version: '2' },
      { id: 'standard-3', role: 'additional', imageUrl: '/api/events/united-2026/accommodation/cabin-standard/gallery/standard-3?v=3', version: '3' },
      { id: 'standard-4', role: 'additional', imageUrl: '/api/events/united-2026/accommodation/cabin-standard/gallery/standard-4?v=4', version: '4' },
      { id: 'standard-5', role: 'additional', imageUrl: '/api/events/united-2026/accommodation/cabin-standard/gallery/standard-5?v=5', version: '5' },
    ],
  },
  {
    id: 'cabin-premium',
    eventId: 'united-2026',
    name: 'Chatka Premium',
    kind: 'cabin',
    inventoryMode: 'limited',
    unitsTotal: 4,
    freeUnits: 2,
    capacityPerUnit: 3,
    unitPriceCzk: 1_650,
    personPriceCzk: 0,
    beddingFeePerPersonCzk: 120,
    cityTaxPerPersonPerNightCzk: 25,
    active: true,
    soldOut: false,
    sortOrder: 2,
    visual: {
      hasCustomPhoto: true,
      imageUrl: '/api/events/united-2026/accommodation/cabin-premium/photo?v=premium-v1',
      version: 'premium-v1',
    },
    photos: [{ id: 'cover', role: 'cover', imageUrl: '/api/events/united-2026/accommodation/cabin-premium/photo?v=premium-v1', version: 'premium-v1' }],
  },
];

const currentEvent = {
  id: 'united-2026',
  year: 2026,
  title: 'E36 United 2026',
  registrationOpen: false, offerDate:'2026-06-01',startsOn:'2026-06-19',endsOn:'2026-06-21',admissionRegisteredCzk:0,
  fullWeekendNights: 2,
  saturdayOnlyNights: 1,
};

const firebaseAppModule = `
const apps = [];
export function getApps() { return apps; }
export function initializeApp(config) { const app = { config, name: '[DEFAULT]' }; apps.push(app); return app; }
`;

const firebaseAuthModule = `
const restrictedPersistence=false;
const sessionKey = ${JSON.stringify(MEMBER_SESSION_KEY)};
const identityKey = ${JSON.stringify(MEMBER_IDENTITY_KEY)};
const listeners = new Set();
const auth = { currentUser: null, async authStateReady(){auth.currentUser=sessionUser()}, _getPersistence(){return restrictedPersistence?'NONE':'LOCAL'} };
const identity = () => { try { return JSON.parse(localStorage.getItem(identityKey) || '{}'); } catch { return {}; } };
const createUser = () => { const current = identity(); return ({
  uid: current.id || ${JSON.stringify(memberId)},
  email: current.email || 'eva@example.test',
  displayName: current.name || 'Eva Nováková',
  emailVerified: true,
  getIdToken: async () => 'e2e-member-token'
}); };
let memoryUser = null;
const sessionUser = () => restrictedPersistence ? memoryUser : localStorage.getItem(sessionKey) === 'true' ? createUser() : null;
const publish = user => { auth.currentUser = user; for (const listener of listeners) listener(user); };
window.addEventListener('storage',event=>{if(event.key===sessionKey&&!restrictedPersistence)publish(sessionUser())});
export const browserLocalPersistence = { type: 'LOCAL' };
export const inMemoryPersistence = { type: 'NONE' };
export function getAuth() { return auth; }
export async function setPersistence(target, persistence) { if(restrictedPersistence && persistence?.type === 'LOCAL')throw Object.assign(new Error('Controlled Firebase local persistence unavailable'),{code:'auth/web-storage-unsupported'}); }
export function onAuthStateChanged(target, next) {
  listeners.add(next);
  queueMicrotask(() => { const user = sessionUser(); target.currentUser = user; next(user); });
  return () => listeners.delete(next);
}
export async function signOut() { if(restrictedPersistence)memoryUser=null;else localStorage.setItem(sessionKey, 'false'); publish(null); }
const signIn = () => { const user=createUser(); if(restrictedPersistence)memoryUser=user;else localStorage.setItem(sessionKey,'true');publish(user);return {user}; };
export async function signInWithEmailAndPassword() { return signIn(); }
export async function createUserWithEmailAndPassword() { return signIn(); }
export async function updateProfile() {}
export async function sendEmailVerification() { throw new Error('Unexpected verification email'); }
export async function sendPasswordResetEmail() {}
`;

function jsonResponse(route, payload, status = 200) {
  return route.fulfill({
    status,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, Idempotency-Key',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(payload),
  });
}

export async function prepareE2ePage(page, {
  authenticated = false,
  // Existing LIVE journeys exercise a member who explicitly opted in. New
  // default/legacy-profile scenarios pass false and start without this key.
  showProgramLive = true,
  authMemoryOnly = false,
  verificationHarness = false,
  carsFailure = false,
  memberStatus = 'active',
  registrationOpen = false,
  preliminaryEnabled = false,
  publicRegistrationOpen = registrationOpen || !preliminaryEnabled,
  reservation = null,
  cars = null,
  clubPayload = null,
  clubProfiles = null,
  approvedGallery = null,
  member = null,
  accommodations = accommodationOptions,
  ignoreConsoleError = () => false,
} = {}) {
  let currentReservation=reservation;
  let currentPreliminary=null;
  const plannerDrafts=new Map();
  let currentCars=cars??[{
    id:'car-001',nickname:'Estoril',body:'Coupé',model:'328i',year:1996,color:'Estoril Blau',primary:true,photos:[],
  }];
  const observations = { pageErrors: [], consoleErrors: [], unhandledApi: [], requests: [], carWrites: [], reservationWrites: [], preliminaryWrites: [], reservationRequestWrites: [], reservationRequestAcknowledgements: [], reservationCarWrites: [], profileWrites: [], setReservation(value){currentReservation=value}, async switchMember(value){memberProfile={...memberProfile,...value};currentPreliminary=null;await page.evaluate(({identityKey,seedKey,profile})=>{const encoded=JSON.stringify(profile);sessionStorage.setItem(seedKey,encoded);localStorage.setItem(identityKey,encoded)},{identityKey:MEMBER_IDENTITY_KEY,seedKey:MEMBER_IDENTITY_SEED_KEY,profile:memberProfile})} };
  let memberProfile = {
    id: memberId,
    memberCode: 'EU036',
    name: 'Eva Nováková',
    nickname: 'Eva',
    email: 'eva@example.test',
    phone: '+420 700 000 036',
    role: 'member',
    status: memberStatus,
    emailVerified: true,
    hideOnClub: false,
    createdAt: '2021-06-01T00:00:00.000Z',
    ...(member || {}),
  };
  memberProfile.showProgramLive=showProgramLive;
  page.on('pageerror', error => observations.pageErrors.push(error.stack || error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const entry = { text: message.text(), url: message.location().url || '' };
    if (!ignoreConsoleError(entry)) observations.consoleErrors.push(entry);
  });

  await page.addInitScript(({ key, initialValue }) => {
    try {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, initialValue);
    } catch {}
  }, { key: MEMBER_SESSION_KEY, initialValue: authenticated ? 'true' : 'false' });
  await page.addInitScript(({identityKey,seedKey,profile}) => {
    try {
      const encoded=JSON.stringify(profile);
      if(sessionStorage.getItem(seedKey)===null)sessionStorage.setItem(seedKey,encoded);
      localStorage.setItem(identityKey,sessionStorage.getItem(seedKey)||encoded);
    } catch {}
  }, {identityKey:MEMBER_IDENTITY_KEY,seedKey:MEMBER_IDENTITY_SEED_KEY,profile:memberProfile});

  await page.route('https://static.wixstatic.com/**', route => route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    body: imageSvg,
  }));
  await page.route('https://i.ytimg.com/**', route => route.fulfill({
    status: 200,
    contentType: 'image/svg+xml',
    body: imageSvg,
  }));
  await page.route('https://www.openstreetmap.org/export/embed.html**', route => route.fulfill({
    status: 200,
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><title>Map fixture</title>',
  }));
  await page.route('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript; charset=utf-8',
    body: firebaseAppModule,
  }));
  await page.route('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js', route => route.fulfill({
    status: 200,
    contentType: 'text/javascript; charset=utf-8',
    body: firebaseAuthModule
      .replace('emailVerified: true,','emailVerified: '+JSON.stringify(memberProfile.emailVerified)+',')
      .replace("export async function sendEmailVerification() { throw new Error('Unexpected verification email'); }",verificationHarness?`export async function sendEmailVerification(){window.__verificationSends=(window.__verificationSends||0)+1;if(window.__verificationFailure)throw Object.assign(new Error('Captured provider rejection'),{code:'auth/too-many-requests'})}
export async function reload(user){
  const verified=window.__emailVerified===true;
  window.__verificationChecks=(window.__verificationChecks||0)+1;
  await window.__verificationGate;
  user.emailVerified=verified;
  if(user.emailVerified)user.getIdToken=async force=>force?'e2e-refreshed-token':'e2e-member-token';
}`:"export async function sendEmailVerification() { throw new Error('Unexpected verification email'); }")
      .replace('const restrictedPersistence=false;',`const restrictedPersistence=${JSON.stringify(authMemoryOnly)};`)
      .replace(JSON.stringify(memberId), JSON.stringify(memberProfile.id))
      .replace("'eva@example.test'", JSON.stringify(memberProfile.email))
      .replace("'Eva Nováková'", JSON.stringify(memberProfile.name)),
  }));

  await page.route(`${API_BASE}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    observations.requests.push(`${request.method()} ${url.pathname}`);

    if (url.pathname === '/api/merch/catalog' && request.method() === 'GET') {
      await jsonResponse(route, {products:[],settings:{paused:true,discountBasisPoints:null,rewardThreshold:12},ready:false});return;
    }

    if (request.method() === 'OPTIONS') {
      await route.fulfill({
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, Idempotency-Key',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        },
      });
      return;
    }
    if (/\/api\/events\/united-2026\/accommodation\/[^/]+\/(?:photo|gallery\/[^/]+)$/.test(url.pathname)) {
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: imageSvg });
      return;
    }
    if (/^\/api\/united-club\/members\/[^/]+\/media\/cars\/[^/]+$/.test(url.pathname) || /^\/api\/gallery\/media\/[^/]+$/.test(url.pathname)) {
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: imageSvg });return;
    }
    if (url.pathname === '/api/gallery/approved') {
      await jsonResponse(route,{ok:true,photos:approvedGallery||[]});return;
    }
    if (url.pathname === '/api/events/current') {
      await jsonResponse(route, { event: {...currentEvent,registrationOpen:publicRegistrationOpen,preliminaryEnabled}, accommodationOptions:accommodations });
      return;
    }
    if(url.pathname==='/api/registration-check'&&request.method()==='GET')return jsonResponse(route,{ok:true,siteKey:null});
    if (url.pathname === '/api/navigation-state') {
      await jsonResponse(route, { hasWaitingPlan: false, hasReservation: Boolean(currentReservation) });
      return;
    }
    if (['/api/onboarding','/api/planner-handoffs','/api/planner-handoffs/claim'].includes(url.pathname)) {
      await jsonResponse(route,{ok:true});return;
    }
    if (url.pathname === '/api/me/verification-email' && request.method()==='POST' && verificationHarness) {
      return jsonResponse(route,{ok:true,delivery:'firebase'});
    }
    if (url.pathname === '/api/me') {
      await jsonResponse(route, {
        profileExists: true,
        member: memberProfile,
      });
      return;
    }
    if(url.pathname==='/api/me/mailing-preference'&&request.method()==='GET')return jsonResponse(route,{subscribed:false,status:'unknown',source:null,at:null,eligibility:{status:'review_required',reason:'mailing_consent_unknown'}});
    if(url.pathname==='/api/me/live-preference'&&request.method()==='PUT'){
      const body=request.postDataJSON();if(typeof body.showProgramLive!=='boolean'||Object.keys(body).length!==1){await jsonResponse(route,{error:'invalid_preference'},400);return}
      memberProfile.showProgramLive=body.showProgramLive;await jsonResponse(route,{ok:true,showProgramLive:body.showProgramLive});return;
    }
    if (url.pathname === '/api/bootstrap' && request.method() === 'POST') {
      const body = request.postDataJSON();
      observations.profileWrites.push(body);
      memberProfile = { ...memberProfile, ...body };
      await jsonResponse(route, { member: memberProfile });
      return;
    }
    if (url.pathname === '/api/cars') {
      if (carsFailure) {
        await jsonResponse(route, { message: 'garage_fixture_unavailable' }, 503);
        return;
      }
      if(request.method()==='POST'){
        const body=request.postDataJSON(),created={id:`car-e2e-${currentCars.length+1}`,...body,photos:[]};observations.carWrites.push(body);currentCars=[...currentCars,created];await jsonResponse(route,{ok:true,car:created},201);return;
      }
      await jsonResponse(route, { cars: currentCars });
      return;
    }
    if(url.pathname==='/api/preliminary-reservations/current'){
      if(request.method()==='PUT'){
        const body=request.postDataJSON();observations.preliminaryWrites.push(body);currentPreliminary={id:'preliminary-e2e',eventId:currentEvent.id,status:'active',revision:(currentPreliminary?.revision||0)+1,preferences:{...body}};
      }else if(request.method()==='DELETE')currentPreliminary={...currentPreliminary,status:'cancelled'};
      await jsonResponse(route,{ok:true,event:currentEvent,enabled:preliminaryEnabled,registrationOpen,preliminary:currentPreliminary});return;
    }
    if (url.pathname === '/api/reservations/current') {
      if (request.method() === 'PUT') {
        const body = request.postDataJSON();
        observations.reservationWrites.push(body);
        await jsonResponse(route, {
          registrationOpen,
          event: currentEvent,
          reservation: {
            ...(currentReservation || {}),
            id: currentReservation?.id || 'reservation-e2e-created',
            eventId: currentReservation?.eventId || currentEvent.id,
            eventYear: currentReservation?.eventYear || currentEvent.year,
            title: currentReservation?.title || currentEvent.title,
            carId: body.carId,
            arrival: body.arrival,
            crew: body.crew,
            attendanceType: body.attendanceType,
            accommodation: body.accommodation,
            accommodationUnits: body.accommodationUnits,
            showShine: body.showShine,
            note: body.note,
          },
          message: 'Rezervace byla uložena.',
          accommodationOptions:accommodations,
        });
        return;
      }
      await jsonResponse(route, {
        registrationOpen,
        event: currentEvent,
        reservation:currentReservation,
        message: 'Registrace zatím není otevřená.',
        accommodationOptions:accommodations,
      });
      return;
    }
    if (url.pathname === '/api/reservations/current/requests' && request.method() === 'POST') {
      const body=request.postDataJSON();observations.reservationRequestWrites.push(body);
      const savedRequest={id:'request-e2e',type:body.type,status:'pending',original:currentReservation,proposed:body.type==='change'?body:null,memberNote:body.memberNote||'',adminComment:'',createdAt:'2026-09-11T10:00:00Z',memberAcknowledgedAt:null};currentReservation={...currentReservation,request:savedRequest,changePending:body.type==='change',cancellationPending:body.type==='cancellation'};
      await jsonResponse(route,{ok:true,request:savedRequest,message:body.type==='change'?'Žádost o změnu byla odeslána.':'Žádost o zrušení byla odeslána.'},201);return;
    }
    if (/^\/api\/reservations\/[^/]+\/requests\/[^/]+\/acknowledge$/.test(url.pathname) && request.method() === 'POST') {
      observations.reservationRequestAcknowledgements.push(url.pathname);const savedRequest={...currentReservation?.request,memberAcknowledgedAt:'2026-09-12T12:00:00Z'};currentReservation={...currentReservation,request:savedRequest,changePending:false};
      await jsonResponse(route,{ok:true,unchanged:false,request:savedRequest,message:'Potvrzení bylo uloženo.'});return;
    }
    if (/^\/api\/reservations\/[^/]+\/car$/.test(url.pathname) && request.method() === 'PATCH') {
      const body=request.postDataJSON();observations.reservationCarWrites.push(body);await jsonResponse(route,{ok:true,carId:body.carId,message:'Auto rezervace bylo změněno.'});return;
    }
    if (url.pathname === '/api/planner-draft') {
      // Autosave is a draft contract, not a preliminary reservation or a booking.
      const key=memberProfile.id;
      if(request.method()==='PUT'){const candidate=request.postDataJSON().draft,previous=plannerDrafts.get(key);if(!previous||candidate.createdAt>previous.createdAt)plannerDrafts.set(key,candidate);await jsonResponse(route,{ok:true,accepted:plannerDrafts.get(key)?.createdAt===candidate.createdAt,draft:plannerDrafts.get(key)||null});return}
      if(request.method()==='DELETE')plannerDrafts.delete(key);
      await jsonResponse(route, {ok:true,draft:plannerDrafts.get(key)||null});
      return;
    }
    if (url.pathname === '/api/united-club') {
      await jsonResponse(route, {
        ok: true,
        points: { available: 7, lifetime: 9 },
        rewardThreshold: 12,
        rating: { key: '328i', name: '328i', minPoints: 8 },
        memberSince: '2021',
        historyCompletedAt: null,
        history: [],
        approvedPhotoCount: 0,
        profileCompletion: {},
        achievements: [],
        featuredAchievements: [],
        clubMembers:{members:[],pagination:{limit:24,offset:0,nextOffset:0,hasMore:false}},
        ...(clubPayload || {}),
      });
      return;
    }
    if (url.pathname === '/api/united-club/gallery-links') {
      const photos=approvedGallery||[],profiles=clubProfiles||{};const links={};
      for(const photo of photos){const profile=profiles[photo.profileRef];if(profile&&!profile.hidden)links[photo.id]=photo.profileRef}
      await jsonResponse(route,{ok:true,links});return;
    }
    const clubProfileMatch=url.pathname.match(/^\/api\/united-club\/members\/([^/]+)$/);
    if(clubProfileMatch){const ref=decodeURIComponent(clubProfileMatch[1]),profile=(clubProfiles||{})[ref];if(!profile||profile.hidden){await jsonResponse(route,{ok:false,error:'club_profile_not_found'},404);return}await jsonResponse(route,{ok:true,profile});return}
    if (url.pathname === '/api/gallery/mine') {
      await jsonResponse(route, { submissions: [], pagination: { hasMore: false } });
      return;
    }

    observations.unhandledApi.push(`${request.method()} ${url.pathname}`);
    await jsonResponse(route, { message: 'Unhandled E2E API fixture' }, 501);
  });

  await ancillaryReads(page,{uid:()=>memberProfile.id});
  return observations;
}

const adminEvent = {
  id: 'united-2026',
  year: 2026,
  title: 'E36 United 2026',
  isCurrent: true,
  registrationStatus: 'open',
  reservationCapacity: 120,
  accommodationCapacity: 12,
  fullWeekendNights: 2,
  saturdayOnlyNights: 1,
  bookingCommitmentCzk: 100_000,
  bookingDueAt: '2026-10-01',
  bookingPaidCzk: 40_000,
  eventEndAt: '2026-09-07',
  paymentTestMode: true,
};

const adminReservation = {
  id: 'reservation-admin-e2e',
  memberId: 'm',
  eventId: adminEvent.id,
  eventYear: adminEvent.year,
  member: { id: 'm', name: 'Eva Nováková', nickname: 'Eva', email: 'eva@example.test', memberCode: 'EU036' },
  carSnapshot: { id: 'car-001', nickname: 'Estoril', body: 'Coupé', model: '328i', year: 1996, color: 'Estoril Blau' },
  arrival: 'Sobota',
  crew: 3,
  attendanceType: 'saturday_only',
  accommodation: 'Chatka',
  accommodationUnits: 2,
  accommodationSnapshot: {
    optionId: 'cabin-premium', optionName: 'Chatka Premium', kind: 'cabin', capacityPerUnit: 3,
    peopleCount: 2, unitCount: 1, unitPriceCzk: 1_650, personPriceCzk: 0,
    beddingFeePerPersonCzk: 120, cityTaxPerPersonPerNightCzk: 25, nights: 1,
    baseTotalCzk: 1_650, personTotalCzk: 0, beddingTotalCzk: 240, cityTaxTotalCzk: 50, totalCzk: 1_940,
  },
  showShine: 'Ano',
  note: 'Příjezd po obědě.',
  reviewNote: '',
  status: 'approved',
  changePending: false,
  capacityConflict: false,
  submittedAt: '2026-08-20T09:00:00Z',
  updatedAt: '2026-08-27T10:00:00Z',
  reviewedAt: '2026-08-21T10:00:00Z',
  payment: {
    amountDueCzk: 4_800, amountPaidCzk: 1_200, balanceCzk: 3_600, remainingCzk: 3_600, overpaymentCzk: 0,
    status: 'underpaid', overdue: false, variableSymbol: '2026123456', accountDisplay: '123 / 9999',
    deadline: '2026-12-01', testMode: true, message: 'E36 UNITED 2026 2026123456',
    spayd: 'SPD*1.0*ACC:CZ5099990000000000000123*AM:3600.00*CC:CZK*X-VS:2026123456*MSG:E36 UNITED 2026 2026123456*DT:20261201',
  },
};

export async function prepareAdminE2ePage(page,{authUid=memberId}={}) {
  const observations = { pageErrors: [], consoleErrors: [], unhandledApi: [], requests: [], campaignWrites: [] };
  const mailingStarter=createMailingStarterDraft();
  let mailingCampaigns=[];
  page.on('pageerror', error => observations.pageErrors.push(error.stack || error.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    observations.consoleErrors.push({ text: message.text(), url: message.location().url || '' });
  });

  await page.addInitScript(({key,identityKey,seedKey,profile}) => {
    try {
      const encoded=JSON.stringify(profile);
      localStorage.setItem(key,'true');sessionStorage.setItem(seedKey,encoded);localStorage.setItem(identityKey,encoded);
    } catch {}
  }, {key:MEMBER_SESSION_KEY,identityKey:MEMBER_IDENTITY_KEY,seedKey:MEMBER_IDENTITY_SEED_KEY,profile:{id:authUid,email:'eva@example.test',name:'Eva Nováková'}});

  await page.route('https://static.wixstatic.com/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: imageSvg }));
  await page.route('https://e36united.cz/united-logo-blue-silver-transparent.png', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: imageSvg }));
  await page.route('https://e36united.cz/united-logo-blue.svg', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', path: 'united-logo-blue.svg' }));
  await page.route('https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: firebaseAppModule }));
  await page.route('https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: firebaseAuthModule.replace(JSON.stringify(memberId),JSON.stringify(authUid)) }));

  await page.route(`${API_BASE}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    observations.requests.push(`${request.method()} ${url.pathname}`);
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, If-Match, Idempotency-Key', 'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS' } });
      return;
    }
    if (/\/api\/events\/united-2026\/accommodation\/[^/]+\/(?:photo|gallery\/[^/]+)$/.test(url.pathname)) {
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: imageSvg });
      return;
    }
    if (url.pathname === '/api/admin/members') {await jsonResponse(route,{members:[],pagination:{page:1,pageSize:50,total:0,totalPages:1}});return;}
    if (url.pathname === '/api/admin/events') {
      await jsonResponse(route, { events: [adminEvent] });
      return;
    }
    if (url.pathname === '/api/admin/preferences' && request.method()==='GET') {await jsonResponse(route,{preferences:factoryPreferences(),revision:0,stored:false});return;}
    if (url.pathname === '/api/admin/dashboard') {await jsonResponse(route,{days:[{day:'2026-08-20',count:1}],missingDateCount:0,attention:{awaiting:1,oldestPendingAt:null},freshness:{generatedAt:'2026-09-08T12:00:00Z'}});return;}
    if (url.pathname === '/api/admin/funnel') {
      await jsonResponse(route,{counts:{members:1,incomplete:0,created:0,claimed:0,unclaimed:0,converted:0,claimedWithoutReservation:0},details:{}});return;
    }
    if (url.pathname === '/api/admin/attention') {
      await jsonResponse(route,{history:{pending:0}});return;
    }
    if (url.pathname === '/api/admin/overview' || url.pathname === '/api/admin/summary') {
      await jsonResponse(route, {
        event: adminEvent,
        attention:{reservations:0,payments:0,gallery:0,history:0},
        freshness:{generatedAt:'2026-09-08T00:00:00Z',businessUpdatedAt:null,consistency:'single-primary-statement'},
        overview: {
          reservations: 1, people: 3, cars: 1,
          statuses: { pending: 0, approved: 1, rejected: 0, cancelled: 0 },
          attendance: { fullWeekend: 0, saturdayOnly: 1, dayVisit: 0 },
          showShine: { yes: 1, no: 0, maybe: 0 },
          accommodation: { units: 1, cabin: 1, tent: 0, none: 0 },
          payments: { paid: 0, unpaid: 0, underpaid: 1, overpaid: 0, overdue: 0, amountDueCzk: 4_800, amountPaidCzk: 1_200, amountRemainingCzk: 3_600 },
          gallery: { pending: 0 },
          history: { attendancePending: 0, snsPending: 0, pending: 0, approved: 0, rejected: 0, total: 0, latestPendingYear: null, latestYear: null, latestYearPending: 0, olderPending: 0 },
        },
      });
      return;
    }
    if (url.pathname === '/api/admin/reservations') {
      await jsonResponse(route, { reservations: [adminReservation] });
      return;
    }
    if (url.pathname === '/api/admin/accommodation') {
      await jsonResponse(route, { options: [{ ...accommodationOptions[1], approvedUnits: 1, pendingUnits: 0, pendingConflictUnits: 0 }] });
      return;
    }
    if (url.pathname === '/api/admin/gallery') {
      await jsonResponse(route, { photos: [] });
      return;
    }
    if (url.pathname === '/api/admin/history/claims') {
      await jsonResponse(route, {
        claims: [],
        counts: { attendancePending: 0, snsPending: 0, pending: 0, approved: 0, rejected: 0, total: 0, latestPendingYear: null, latestYear: null, latestYearPending: 0, olderPending: 0 },
        facets: { years: [] },
        pagination: { page: 1, pageSize: 24, total: 0, totalPages: 1 },
        filters: { status: url.searchParams.get('status') || 'pending', type: url.searchParams.get('type') || 'all', year: url.searchParams.get('year') || 'all', q: url.searchParams.get('q') || '' },
      });
      return;
    }
    if(url.pathname==='/api/admin/mailing/contacts'&&request.method()==='GET')return jsonResponse(route,{contacts:[{id:'contact-e2e',email:'eva@example.test',name:'Eva Nováková',nickname:'Eva',memberId,canonicalMemberId:memberId,participationCount:2,mailingConsent:{status:'yes',source:'explicit',at:'2026-09-01'},eligibility:{status:'eligible',reason:'explicit_mailing_consent'},sources:[{type:'current_member'}]}],pagination:{page:1,total:1,totalPages:1,pageSize:50}});
    if (url.pathname === '/api/admin/mailing/overview') {
      await jsonResponse(route, {
        overview: { totalContacts: 4, currentMembers: 2, historicalOnly: 1, eligible: 1, suppressed: 1, reviewRequired: 1, campaignDrafts: 1 },
      });
      return;
    }
    if(url.pathname==='/api/admin/mailing/segments/config'&&request.method()==='GET')return jsonResponse(route,{version:2,fields:MAILING_FIELDS,events:[{id:'united-2026',year:2026,title:'United 2026',is_current:1}],products:[],tags:[]});
    if (url.pathname === '/api/admin/mailing/segments/preview' && request.method() === 'POST') {
      const segment=request.postDataJSON()?.segment||{};
      await jsonResponse(route, {
        definition: { match: segment.match||'all', rules: segment.rules||[], exclusions: segment.exclusions||[] },
        count: 1,summary:{matching:1,eligible:1,excluded:0,reasons:{}},pagination:{page:1,pageSize:25,total:1,totalPages:1},
        recipients: [{
          id: 'contact-e2e', email: 'eva@example.test', name: 'Eva Nováková', nickname: 'Eva',
          memberId, eventYears: [2026,2025], eligibility: { status: 'eligible', reason: 'explicit_mailing_consent' },
        }],
        truncated: false,
      });
      return;
    }
    if (url.pathname === '/api/admin/mailing/editor-config' && request.method() === 'GET') {
      await jsonResponse(route,{starter:mailingStarter,blockTypes:['hero','heading','rich_text','image','cta','divider','highlight','survey']});
      return;
    }
    if (url.pathname === '/api/admin/mailing/render-preview' && request.method() === 'POST') {
      await jsonResponse(route,{preview:renderMailingTemplate(request.postDataJSON())});
      return;
    }
    if (url.pathname === '/api/admin/mailing/campaigns' && request.method() === 'GET') {
      await jsonResponse(route,{campaigns:mailingCampaigns});
      return;
    }
    if (url.pathname === '/api/admin/mailing/provider-status') {
      await jsonResponse(route,{provider:{state:'not_configured',ready:false,dailyLimit:300,folderConfigured:false}});return;
    }
    const deliveryMatch=url.pathname.match(/^\/api\/admin\/mailing\/campaigns\/([^/]+)\/delivery$/);
    if(deliveryMatch&&request.method()==='GET'){
      await jsonResponse(route,{campaign:mailingCampaigns.find(c=>c.id===deliveryMatch[1]),frozenPreview:null});return;
    }
    if (url.pathname === '/api/admin/mailing/campaigns' && request.method() === 'POST') {
      const body=request.postDataJSON(),now='2026-09-03T18:00:00Z';
      const campaign={id:'campaign-e2e',internalName:body.internalName,subject:body.subject,preheader:body.preheader,templateVersion:body.templateVersion,content:body.content,segment:body.segment,recipientCount:0,status:'draft',createdAt:now,updatedAt:now,sentAt:null};
      mailingCampaigns=[campaign];observations.campaignWrites.push({method:'POST',body});
      await jsonResponse(route,{campaign},201);
      return;
    }
    const mailingCampaignMatch=url.pathname.match(/^\/api\/admin\/mailing\/campaigns\/([^/]+)$/);
    if (mailingCampaignMatch && request.method() === 'PATCH') {
      const body=request.postDataJSON(),current=mailingCampaigns.find(campaign=>campaign.id===mailingCampaignMatch[1]);
      const campaign={...current,...body,id:current.id,recipientCount:0,status:'draft',updatedAt:'2026-09-03T18:05:00Z'};
      mailingCampaigns=mailingCampaigns.map(item=>item.id===campaign.id?campaign:item);observations.campaignWrites.push({method:'PATCH',body});
      await jsonResponse(route,{campaign});
      return;
    }

    observations.unhandledApi.push(`${request.method()} ${url.pathname}`);
    await jsonResponse(route, { message: 'Unhandled Admin E2E API fixture' }, 501);
  });

  observations.ancillaryRuntime=await ancillaryReads(page,{uid:authUid,admin:true});
  return observations;
}

export function expectNoUnexpectedClientErrors(observations) {
  expect(observations.pageErrors, 'uncaught page errors').toEqual([]);
  expect(observations.consoleErrors, 'unexpected browser console errors').toEqual([]);
  expect(observations.unhandledApi, 'API requests missing deterministic fixtures').toEqual([]);
}
