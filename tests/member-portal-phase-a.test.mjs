import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertClubNavigation } from './helpers/club-navigation.mjs';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const memberHtml = read('member.html');
const memberJs = read('member.js');
const memberShellJs = read('member/shell.js');
const memberOverviewJs = read('member/modules/overview.js');
const memberGarageJs = read('member/modules/garage.js');
const memberPhotosJs = read('member/modules/photos.js');
const memberPlannerJs = read('member/modules/planner/index.js');
const memberSessionJs = read('member/session.js');
const memberStateJs = read('member-portal-state.js');
const memberCss = read('member.css');
const portalNavigationJs = read('portal-navigation.js');
const merchHtml = read('merch.html');
const merchJs = read('merch.js');
const galleryHtml = read('galerie.html');
const galleryJs = read('gallery.js');
const authStatesCss = read('auth-states.css');

test('main navigation contains the approved nine internal panels in target order', () => {
  const sidebar = memberHtml.slice(memberHtml.indexOf('<aside class="member-sidebar"'), memberHtml.indexOf('</aside>'));
  const labels = [...sidebar.matchAll(/data-member-section="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(labels, ['overview', 'reservation', 'payments', 'garage', 'club', 'photos', 'account', 'merch', 'live']);
  assert.match(sidebar, /data-member-section="reservation"[\s\S]*?<strong>Rezervace<\/strong><small>Účast a ubytování<\/small>/);
  for (const panel of labels) assert.match(memberHtml, new RegExp(`data-member-panel="${panel}"`));
});

test('United Merch has a member order panel and a distinct public catalogue link', () => {
  const sidebar = memberHtml.slice(memberHtml.indexOf('<aside class="member-sidebar"'), memberHtml.indexOf('</aside>'));
  // Connected Merch and portal-next approve an internal orders destination.
  assert.match(sidebar, /member-nav-shop" data-member-section="merch" data-portal-target="merch"/);
  assert.doesNotMatch(sidebar, /member-nav-shop[^>]*href=/);
  assert.match(memberHtml, /data-member-panel="merch"[\s\S]*href="merch.html"/);
  // Public links retain their destination and use the shared SVG icon set.
  assert.match(read('mobile-navigation.js'), /\['merch.html','merch','Merch e-shop'\]/);
  assert.match(read('mobile-navigation.js'), /navigationIcon\(icon\)/);
});

test('authenticated main mobile menu contains all Member Portal sections', () => {
  const start = memberHtml.indexOf('data-member-main-mobile-nav');
  const mobile = memberHtml.slice(start, memberHtml.indexOf('</div>', start));
  const labels = [...mobile.matchAll(/data-main-member-section="[^"]+"[^>]*>([^<]+)<\/button>/g)].map(match => match[1].replace('&amp;', '&'));
  assert.deepEqual(labels, ['Přehled', 'Rezervace', 'Garáž', 'Platby', 'United Club', 'Moje fotky', 'Účet', 'UNITED LIVE']);
  assert.match(memberHtml, /data-member-main-mobile-nav="" hidden=""/);
  assert.match(memberShellJs, /setMainMobileMemberNavigation\(!liveModeActive\)/);
  assert.match(memberShellJs, /setMainMobileMemberNavigation\(false\)/);
});

test('main mobile menu adds unnumbered logout after its divider and reuses the shared logout function', () => {
  const start = memberHtml.indexOf('data-member-main-mobile-nav');
  const mobile = memberHtml.slice(start, memberHtml.indexOf('</div>', start));
  const divider = mobile.indexOf('member-main-mobile-divider'), logout = mobile.indexOf('member-main-mobile-logout');
  assert.ok(divider > 0 && logout > divider);
  assert.doesNotMatch(mobile.slice(logout), /<span>\d{2}<\/span>/);
  assert.match(memberJs, /async function logoutMember\(\)/);
  assert.match(memberJs, /performMemberLogout/);
  assert.match(memberJs, /onSuccess:\(\)=>\{leaveAccount\(\);/);
  const cleanup=memberJs.slice(memberJs.indexOf('function leaveAccount()'),memberJs.indexOf('async function handleUnitedAuthState'));
  assert.match(cleanup, /sessionAttempt\+\+;[\s\S]*accountEntryIntent=\{kind:'member',section:'overview'\};entryConsumed=false;\s*memberPortalNavigation\?\.close/);
  assert.match(cleanup, /memberSession\.currentUser=null;[\s\S]*resetMemberState\(\{leaving:true\}\);resetAuthForms\(\);activateAuthTab\('login'\);showAuth\(\)/);
  assert.match(memberJs, /Tvoje přihlášení zůstalo aktivní/);
  assert.match(memberJs, /\$\$\('\[data-logout\]'\)\.forEach\(button=>button\.addEventListener\('click',logoutMember\)\)/);
});

test('desktop sidebar action, main mobile menu and Account expose shared logout in a separated footer and Account', () => {
  const heroStart = memberHtml.indexOf('data-member-hero=');
  const hero = memberHtml.slice(heroStart, memberHtml.indexOf('<div class="portal-nav-viewport">', heroStart));
  const navStart = memberHtml.indexOf('<div class="member-portal-nav');
  const nav = memberHtml.slice(navStart, memberHtml.indexOf('<div class="member-content">', navStart));
  const sidebarStart = memberHtml.indexOf('<aside class="member-sidebar"');
  const sidebarEnd = memberHtml.indexOf('</aside>', sidebarStart);
  const sidebar = memberHtml.slice(sidebarStart, sidebarEnd);
  const account = memberHtml.slice(memberHtml.indexOf('data-member-panel="account"'));
  assert.doesNotMatch(hero, /data-logout|member-hero-logout/);
  assert.match(sidebar, /member-nav-footer[\s\S]*data-member-section="live"[\s\S]*data-logout/);
  assert.ok(nav.indexOf('member-sidebar-logout') > nav.indexOf('member-nav-footer'));
  assert.doesNotMatch(nav, /data-portal-menu-open|data-portal-sheet/);
  assert.match(account, /account-logout" data-logout(?:="")? type="button"/);
  assert.equal((memberHtml.match(/\bdata-logout(?:="")?(?=[\s>])/g)||[]).length,3);
  assert.match(memberCss, /\.member-sidebar-logout\{width:100%;min-height:44px;margin-top:10px/);
  assert.match(memberCss, /@media\(max-width:1050px\)\{\.member-sidebar-logout\{display:none\}\}/);
  assert.match(memberJs, /\$\$\('\[data-logout\]'\)\.forEach\(button=>button\.addEventListener\('click',logoutMember\)\)/);
});

test('duplicate internal mobile hamburger is removed while the horizontal scroller remains', () => {
  const navStart = memberHtml.indexOf('<div class="member-portal-nav');
  const nav = memberHtml.slice(navStart, memberHtml.indexOf('<div class="member-content">', navStart));
  assert.doesNotMatch(nav, /portal-menu-button|data-portal-menu-open|portal-nav-sheet|data-portal-sheet/);
  assert.match(nav, /portal-nav-viewport[\s\S]*?<aside class="member-sidebar" data-portal-tablist[^>]*>/);
  assert.equal((nav.match(/data-member-section="/g)||[]).length,9);
  assert.match(memberCss, /@media\(max-width:1050px\)\{\.member-portal-nav\{grid-template-columns:minmax\(0,1fr\)\}\}/);
  assert.match(portalNavigationJs, /scrollIntoView/);
});

test('main mobile submenu delegates section state to openSection and closes the hamburger', () => {
  assert.match(memberShellJs, /\$\$\('\[data-main-member-section\]'\)\.forEach\(button=>button\.addEventListener\('click',\(\)=>\{openSection\(button\.dataset\.mainMemberSection\);closeMainMenu\(\)\}\)\)/);
  assert.match(memberShellJs, /\$\$\('\[data-main-member-section\]'\)\.forEach\(button=>button\.classList\.toggle\('is-active',button\.dataset\.mainMemberSection===id\)\)/);
  assert.match(memberShellJs, /data-member-entry[\s\S]*openSection\('overview'\)/);
});

test('Můj United active underline belongs to its label, not the decorative marker', () => {
  assert.match(memberHtml, /nav-member-label">Účet<\/span>/);
  assert.match(memberCss, /\.member-top-nav a\.nav-member\.active::after\{display:none\}/);
  assert.match(memberCss, /\.member-top-nav \.nav-member\.active \.nav-member-label::after/);
  assert.match(memberCss, /\.member-top-nav a\.nav-member\.active\{text-decoration:none\}/);
});

test('authenticated entry keeps Overview fallback but applies a handoff before canonical navigation', () => {
  assert.match(memberHtml, /member-nav-item is-active" data-member-section="overview"/);
  assert.match(memberHtml, /member-section is-active" data-member-panel="overview"/);
  assert.match(memberJs, /showApp\(\);\s*memberSession.authFlowActive=false;[\s\S]*?attempt.finish\(\);/);
  assert.match(memberJs, /memberMerch.startup\(\);\s*if\(!errors.reservation\)await memberPlanner\.applyPlannerDraft/);
  // One consumed intent replaces the former URL-provenance redirect. Optional reads cannot choose another destination.
  assert.match(memberJs, /const intent=consumeEntryNavigation\(navigationRevision\);[\s\S]*?const initialSection=intent\?\.section;[\s\S]*?if\(initialSection==='live'\)[\s\S]*?memberLive\.startup\(\{requested:true\}\)/);
  assert.match(memberJs, /onSectionChange:invalidateEntryNavigation/);
  assert.doesNotMatch(memberJs, /await showArrivalInvitation|memberUrlParams\.get\('returnTo'\)/);
  assert.doesNotMatch(memberJs, /requestedMemberPanel/);
  assert.match(memberPlannerJs, /applyPlannerHandoffToForm\(\{navigate:false\}\)/);
  const draftFlow = memberPlannerJs.slice(memberPlannerJs.indexOf('async function applyPlannerDraft'), memberPlannerJs.indexOf('function handleGarageCarSaved'));
  assert.doesNotMatch(draftFlow, /openSection\('reservation'\)/);
});

test('initial auth markup is loading, not anonymous', () => {
  assert.match(memberHtml, /data-auth-status-view/);
  assert.match(memberHtml, /data-auth-view="" hidden/);
  assert.match(memberHtml, /data-app-view="" hidden/);
  assert.match(merchHtml, /data-benefit-state="loading"/);
  assert.match(merchHtml, /data-benefit-anonymous hidden/);
  assert.match(galleryJs, /setAuthState\('loading'\)/);
});

test('all public member-aware pages use the shared auth bootstrap', () => {
  for (const source of [memberSessionJs, merchJs, galleryJs]) assert.match(source, /initUnitedAuth/);
  assert.match(merchHtml, /auth-states\.css\?v=20260923-theme2/);
  assert.match(galleryHtml, /auth-states\.css\?v=20260923-theme2/);
  assert.match(authStatesCss, /gallery-auth-state/);
  assert.match(authStatesCss, /member-benefit-loading\[hidden\].*display:none!important/);
  assert.match(authStatesCss, /data-benefit-retry\]\[hidden\].*display:none!important/);
  assert.doesNotMatch(merchJs, /catch\([^)]*\)\{renderAnonymous/);
  assert.doesNotMatch(galleryJs, /catch\([^)]*\)\{[^}]*setAuthState\(\)/);
});

test('login profile failure cannot automatically sign out an authenticated Firebase user', () => {
  const loginStart = memberJs.indexOf(`$('[data-auth-form="login"]')`);
  const registerStart = memberJs.indexOf(`$('[data-auth-form="register"]')`);
  const loginFlow = memberJs.slice(loginStart, registerStart);
  assert.ok(loginStart >= 0 && registerStart > loginStart);
  assert.doesNotMatch(loginFlow, /signOut/);
  assert.match(loginFlow, /restoreAuthenticatedSession/);
});

test('overview keeps the profile and current registration hierarchy without a redundant action-center intro', () => {
  const overview = memberHtml.slice(memberHtml.indexOf('data-member-panel="overview"'), memberHtml.indexOf('data-member-panel="reservation"'));
  assert.doesNotMatch(overview, /ACTION CENTER|Co je teď důležité/);
  assert.match(overview, /Všechno ready/);
  assert.match(overview, /data-reservation-overview-card="" hidden/);
  assert.doesNotMatch(overview, /United Merch|badges-preview|points-card/);
  assert.match(memberOverviewJs, /deriveOverviewState/);
});

test('new-member reservation entry and private note cleanup are explicit', () => {
  assert.match(memberHtml, /data-reservation-form-anchor tabindex="-1"/);
  assert.match(memberShellJs, /data-reservation-form-jump/);
  assert.match(memberShellJs, /scrollIntoView\(\{behavior:'smooth',block:'start'\}\)/);
  assert.match(memberPlannerJs, /reservationForm\?\.reset\(\)/);
  assert.match(memberPlannerJs, /reservationForm\.elements\.note\.value=''/);
  assert.match(memberPlannerJs, /return !reservation\?true:/);
  assert.match(memberJs, /data\.profile\?\.id&&data\.profile\.id!==user\.uid/);
  assert.match(memberGarageJs, /Fotografie není povinná, ale doporučujeme ji nahrát\./);
});

test('hero follows primary car and the authorized private-photo path', () => {
  assert.match(memberHtml, /data-member-hero/);
  assert.match(memberStateJs, /cars\.find\(car => car\?\.primary\) \|\| cars\[0\]/);
  assert.match(memberGarageJs, /getPrivateCarPhotoUrl\(photoId\)/);
  assert.match(memberGarageJs, /URL\.revokeObjectURL/);
  assert.match(memberGarageJs, /carPhotoRequestGeneration/);
  assert.match(memberGarageJs, /stale_car_photo_request/);
  assert.match(memberStateJs, /Přidat fotku auta/);
  assert.doesNotMatch(memberStateJs, /Přidat první auto/);
});

test('community submissions keep the existing flow in their own main panel', () => {
  const club = memberHtml.slice(memberHtml.indexOf('data-member-panel="club"'), memberHtml.indexOf('</section>', memberHtml.indexOf('data-member-panel="club"')));
  const photos = memberHtml.slice(memberHtml.indexOf('data-member-panel="photos"'), memberHtml.indexOf('data-member-panel="account"'));
  assert.doesNotMatch(club, /Moje fotky|data-club-tab="photos"|data-member-gallery-form/);
  assert.match(photos, /data-member-gallery-form/);
  assert.match(photos, /fotky z United/i);
  assert.match(memberPhotosJs, /api\/gallery\/submissions/);
});

test('United Club is one coherent Points, history and Achievements page on every viewport', () => {
  const clubStart = memberHtml.indexOf('data-member-panel="club"');
  const club = memberHtml.slice(clubStart, memberHtml.indexOf('data-member-panel="photos"', clubStart));
  assertClubNavigation(club,memberHtml);
  assert.doesNotMatch(club, /data-club-panel/);
  assert.ok(club.indexOf('data-club-anchor="history"') < club.indexOf('data-club-anchor="points"'));
  assert.ok(club.indexOf('data-club-anchor="history"') < club.indexOf('data-club-anchor="achievements"'));
  assert.match(club, /Moje účasti/);
  assert.match(club, /ACHIEVEMENTS/);
  assert.doesNotMatch(club, /MILNÍKY|VÝHODY/);
  assert.doesNotMatch(memberJs, /mobileClubQuery|openClubTab/);
});

test('responsive hero and hybrid mobile navigation invariants remain explicit', () => {
  assert.match(memberCss, /Member Portal Phase A\.1/);
  assert.match(memberCss, /member-logged-hero[^}]*min-height:340px/);
  assert.match(memberCss, /@media\(max-width:1050px\)[\s\S]*min-height:290px/);
  assert.match(memberCss, /@media\(max-width:700px\)[\s\S]*min-height:270px/);
  assert.match(memberCss, /overflow-wrap:anywhere/);
  assert.match(memberCss, /object-fit:cover/);
  assert.match(portalNavigationJs, /scrollIntoView/);
  assert.match(portalNavigationJs, /event\.key === 'Escape'/);
  assert.match(portalNavigationJs, /event\.key !== 'Tab'/);
  assert.match(portalNavigationJs, /portal-sheet-open/);
  assert.match(portalNavigationJs, /returnFocus\?\.focus/);
});
