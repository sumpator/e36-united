import {test,expect} from '@playwright/test';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from './fixtures.mjs';
import {commandFixture} from './command-fixture.mjs';
import {memberRuntime} from '../helpers/admin-member-runtime.mjs';
import {getPreliminaryReservation,putPreliminaryReservation,cancelPreliminaryReservation,listAdminPreliminaryReservations,savePreliminarySettings} from '../../worker/domains/reservations/preliminary.js';
import {getCurrentReservation,putCurrentReservation} from '../../worker/domains/reservations/index.js';
import {createCar,listCars,updateCar} from '../../worker/domains/garage.js';
const origin='https://e36united.cz';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,content-type','Access-Control-Allow-Methods':'GET,PUT,DELETE,OPTIONS','Content-Type':'application/json'};
const incoming=q=>new Request(q.url(),{method:q.method(),headers:q.headers(),...(q.method()==='GET'?{}:{body:q.postData()})});
const fulfill=async(route,response)=>route.fulfill({status:response.status,headers,body:await response.text()});
const stableScroll=page=>page.evaluate(()=>new Promise(resolve=>{let previous=scrollY,stable=0;const frame=()=>{const current=scrollY;stable=Math.abs(current-previous)<.5?stable+1:0;previous=current;if(stable>=8)resolve(current);else requestAnimationFrame(frame)};requestAnimationFrame(frame)}));

for(const width of [1440,390])test(`PLAN shared modal saves without a car and survives a new session ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});
 const observations=await prepareE2ePage(page,{authenticated:true,registrationOpen:false,cars:[]});
 const r=memberRuntime();r.db.exec("DELETE FROM reservations;DELETE FROM preliminary_reservations;UPDATE events SET id='united-2026',registration_status='closed' WHERE id='e';INSERT INTO event_preliminary_settings(event_id,enabled,write_token) VALUES('united-2026',1,'fixture')");
 r.db.exec("DELETE FROM car_photos WHERE car_id IN(SELECT id FROM cars WHERE member_id='m');DELETE FROM cars WHERE member_id='m'");
 // The newly selected car must exist in the same isolated DB as the plan write.
 await page.route('https://api.e36united.cz/api/cars**',async route=>{const q=route.request(),u=new URL(q.url());if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});const response=q.method()==='GET'?await listCars(r.env,{uid:'m'},origin):q.method()==='POST'?await createCar(incoming(q),r.env,{uid:'m'},origin):await updateCar(incoming(q),r.env,{uid:'m'},u.pathname.split('/').at(-1),origin);await fulfill(route,response)});
 let serverDraft=null;
 await page.route('https://api.e36united.cz/api/planner-draft**',route=>route.fulfill({status:200,headers,json:{ok:true,draft:route.request().method()==='GET'?serverDraft:null,deleted:route.request().method()==='DELETE'}}));
 await page.route('https://api.e36united.cz/api/{preliminary-reservations,reservations}/current',async route=>{
 const q=route.request();if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
 const prelim=q.url().includes('/preliminary-reservations/');
  if(!prelim&&q.method()==='GET')return route.fallback();
  const response=prelim?(q.method()==='GET'?await getPreliminaryReservation(r.env,{uid:'m'},origin):q.method()==='DELETE'?await cancelPreliminaryReservation(incoming(q),r.env,{uid:'m'},origin):await putPreliminaryReservation(incoming(q),r.env,{uid:'m'},origin)):
   q.method()==='GET'?await getCurrentReservation(r.env,{uid:'m'},origin):await putCurrentReservation(incoming(q),r.env,{uid:'m'},origin);
  await fulfill(route,response);
 });
 const open=async()=>{await page.goto('/member.html?section=reservation');await expect(page.locator('[data-app-view]')).toBeVisible();const intro=page.locator('[data-onboarding-intro-modal]');if(await intro.isVisible())await intro.getByRole('button',{name:'Zavřít úvod'}).click();await expect(intro).toBeHidden();};
 await open();if(process.env.E36_REVIEW_SCREENSHOTS){if(width===390){await page.locator('.member-bottom-nav [data-mobile-section="overview"]').click();}else await page.locator('.member-sidebar [data-member-section="overview"]').click();const onboarding=page.locator('[data-united-onboarding]');await expect(onboarding.locator('[data-onboarding-profile] strong')).toHaveText('United profil');await expect(onboarding.locator('[data-jump],a[href]')).toHaveCount(1);await expect(onboarding.locator('.onboarding-optional-copy')).toHaveText('Už jsi byl na United? Dolož účast nebo přidej fotky do galerie — za ověřené aktivity sbíráš body a za 12 získáš slevu 36 % na merch.');await onboarding.screenshot({path:`test-results/member-ux-final/incomplete-profile-card-${width}.png`});if(width===390)await page.locator('.member-bottom-nav [data-mobile-section="reservation"]').click();else await page.locator('.member-sidebar [data-member-section="reservation"]').click()}

 const modal=page.locator('[data-member-planner-modal]'),form=modal.locator('[data-reservation-form]'),submit=form.locator('[data-reservation-submit]');
 await expect(page.locator('[data-reservation-status-card], .reservation-status-card')).toContainText('Zatím přijímáme předběžné registrace.');await expect(page.locator('[data-preliminary-detail]')).toBeVisible();await page.locator('[data-member-plan-open]').click();await expect(modal).toBeVisible();
 await expect(modal.locator('[data-member-planner-title]')).toHaveText('Registruj se na United');await expect(modal).not.toContainText('WEEKEND PLANNER');await expect(modal.getByRole('button',{name:'Zavřít',exact:true})).toBeVisible();
 await expect(submit).toContainText('Uložit předběžnou registraci');await expect(form.locator('[name="carId"]')).toHaveValue('');
 const plannerCar=modal.locator('[data-car-select]'),add=modal.locator('[data-member-planner-add-car]');
 await expect(plannerCar).toBeHidden();await expect(add).toBeVisible();await expect(modal.locator('[data-car-later]')).toBeVisible();
 if(width===1440){await add.click();const carModal=page.locator('[data-car-modal]');await expect(carModal).toBeVisible();await carModal.getByRole('button',{name:'Zavřít formulář auta'}).click();await expect(carModal).toBeHidden();await expect(modal).toBeVisible();await expect(plannerCar).toHaveValue('')}
 if(width===390){const dialogBox=await modal.locator('.reservation-change-planner-dialog').boundingBox(),formBox=await form.boundingBox(),right=390-(dialogBox.x+dialogBox.width);expect(dialogBox.x).toBeGreaterThanOrEqual(10);expect(dialogBox.x).toBeLessThanOrEqual(12);expect(right).toBeGreaterThanOrEqual(10);expect(right).toBeLessThanOrEqual(12);expect(formBox.x-dialogBox.x).toBeGreaterThanOrEqual(10)}
 await modal.locator('[data-member-stay="0"]').click();await modal.locator('[data-member-sleep="Chatka"]').click();await form.locator('[name="accommodationOptionId"]').selectOption('cabin-standard');
 const sleepStep=modal.locator('.planner-step--sleep'),optionSlot=modal.locator('[data-member-accommodation-option-slot]'),previewSlot=modal.locator('[data-member-accommodation-preview-slot]');await expect(previewSlot.locator('[data-member-accommodation-gallery]')).toBeVisible();await expect(previewSlot.locator('img')).toHaveAttribute('src',/cabin-standard/);
 const optionBox=await optionSlot.boundingBox(),previewBox=await previewSlot.boundingBox();if(width===1440)expect(previewBox.x).toBeGreaterThan(optionBox.x+optionBox.width-1);else expect(previewBox.y).toBeGreaterThan(optionBox.y+optionBox.height-1);
 if(width===1440){const geometry=await modal.locator('.planner-step--stay').evaluate(step=>{const section=step.getBoundingClientRect(),controls=step.querySelector('.member-planner-step-controls').getBoundingClientRect(),preview=step.querySelector('.planner-context-preview').getBoundingClientRect();return{topDelta:Math.abs(controls.top-preview.top),bottomGap:section.bottom-Math.max(controls.bottom,preview.bottom)}});expect(geometry.topDelta).toBeLessThanOrEqual(1);expect(geometry.bottomGap).toBeLessThanOrEqual(24)}
 if(process.env.E36_REVIEW_SCREENSHOTS){const reviewImage=previewSlot.locator('img');await reviewImage.evaluate(image=>{image.src='assets/images/program/saturday.webp'});await expect.poll(()=>reviewImage.evaluate(image=>image.complete&&image.naturalWidth>0)).toBe(true);await sleepStep.screenshot({path:`test-results/member-ux-review/plan-chatka-${width}.png`});const dialog=modal.locator('.reservation-change-planner-dialog');await dialog.evaluate(node=>{node.scrollTop=0});await dialog.screenshot({path:`test-results/member-ux-review/planner-${width}.png`})}
 await modal.locator('[data-member-stay="2"]').click();
 await expect(modal.locator('[data-member-stay-image]')).toHaveAttribute('src','assets/images/program/sunday.jpg');
 await modal.locator('[data-member-crew-plus]').click();await expect(form.locator('[name="crew"]')).toHaveValue('3');await expect(modal.locator('[data-member-crew-number]')).toHaveText('03');await expect(modal.locator('[data-member-crew-icons] .planner-context-person:not(.is-ghost)')).toHaveCount(3);
 await modal.locator('[data-member-show="Ano"]').click();await expect(modal.locator('[data-member-show-image]')).toHaveAttribute('src','pohary.jpg');
 await modal.locator('[data-member-show="Možná"]').click();await expect(modal.locator('[data-member-show-image]')).toHaveAttribute('src','assets/images/program/friday.webp');await expect(modal.locator('.planner-step--car')).toBeVisible();await expect(modal.locator('.planner-step--car')).not.toContainText('Poznámka pro tým');await expect(modal.locator('.member-planner-note')).toContainText('Poznámka pro tým');await form.locator('[name="note"]').fill('Zájem bez závazku');await expect(form.locator('[name="preliminaryCrewDetails"]')).toBeHidden();if(process.env.E36_REVIEW_SCREENSHOTS){await modal.locator('.planner-step--car').scrollIntoViewIfNeeded();await page.screenshot({path:`test-results/member-ux-final/preliminary-planner-bottom-${width}.png`,fullPage:false})}
 if(width===390){await page.setViewportSize({width:360,height:800});const compactDialog=await modal.locator('.reservation-change-planner-dialog').boundingBox();expect(compactDialog.x).toBeGreaterThanOrEqual(9);expect(360-(compactDialog.x+compactDialog.width)).toBeGreaterThanOrEqual(9);expect(await modal.locator('.reservation-change-planner-dialog').evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);await expect(submit).toBeVisible();await expect(modal.getByRole('button',{name:'Zavřít',exact:true})).toBeVisible();await page.setViewportSize({width:390,height:900})}
 await submit.click();await expect(modal).toBeHidden();await expect(page.locator('[data-preliminary-copy]')).toHaveText('Až otevřeme registrace, dáme Ti vědět a registraci dokončíš.');await expect(page.locator('[data-member-plan-disclaimer]')).toHaveText('Nezávazná · bez zajištěné kapacity.');await expect(page.locator('[data-reservation-summary]>div')).toHaveCount(5);
  const noCarAction=page.locator('[data-registration-car-action]');await expect(noCarAction).toContainText('Auto přidám později');await expect(noCarAction).toContainText('+ Přidat auto');await expect(noCarAction).toBeVisible();await expect(noCarAction).toBeEnabled();await expect(noCarAction).toHaveCSS('background-color','rgba(0, 0, 0, 0)');const carTile=page.locator('[data-reservation-summary]>div').filter({has:noCarAction});await expect(carTile).toHaveCSS('border-radius','10px');expect(await carTile.evaluate(n=>getComputedStyle(n).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
 expect(r.db.prepare('SELECT COUNT(*) n FROM reservations').get().n).toBe(0);expect(r.db.prepare('SELECT COUNT(*) n FROM member_qr_identities').get().n).toBe(0);
 expect(JSON.parse(r.db.prepare('SELECT preferences_json FROM preliminary_reservations').get().preferences_json).carId).toBeNull();if(process.env.E36_REVIEW_SCREENSHOTS){const reviewImage=page.locator('.reservation-unified-card .member-saved-accommodation-visual img');if(await reviewImage.count()){await reviewImage.evaluate(image=>{image.src='assets/images/program/saturday.webp'});await expect.poll(()=>reviewImage.evaluate(image=>image.complete&&image.naturalWidth>0)).toBe(true)}await page.locator('.reservation-unified-card').screenshot({path:`test-results/member-ux-review/preliminary-summary-${width}.png`})}
 await page.reload();await expect(page.locator('[data-preliminary-copy]')).toHaveText('Až otevřeme registrace, dáme Ti vědět a registraci dokončíš.');if(width===390){await page.locator('.member-bottom-nav [data-mobile-section="overview"]').click();}else await page.locator('.member-sidebar [data-member-section="overview"]').click();const overviewCard=page.locator('[data-reservation-overview-card]');await expect(overviewCard.locator('[data-reservation-overview-action]')).toContainText('Upravit předběžnou registraci');await overviewCard.click();await expect(page.locator('[data-member-panel="reservation"]')).toHaveClass(/is-active/);await expect(modal).toBeVisible();await modal.getByRole('button',{name:'Zavřít Planner'}).click();const editPlan=page.locator('[data-member-plan-open]');await stableScroll(page);
 if(width===390){await expect(page.locator('[data-preliminary-add-car]')).toBeHidden();await page.locator('[data-registration-car-action]').click();const carModal=page.locator('[data-car-modal]'),carForm=carModal.locator('[data-car-form]');await expect(carModal).toBeVisible();await carForm.locator('[name="nickname"]').fill('Planner E36');await carForm.locator('[name="model"]').fill('318is');await carForm.locator('[type="submit"]').click();await expect(carModal).toBeHidden();await expect(modal).toBeVisible();await expect(form.locator('[name="note"]')).toHaveValue('Zájem bez závazku');await expect(form.locator('[name="carId"] option')).toHaveCount(3);await expect(form.locator('[name="carId"]')).toHaveValue(r.db.prepare("SELECT id FROM cars WHERE nickname='Planner E36'").get().id)}else await editPlan.click();
 await expect(modal.locator('[data-member-planner-title]')).toHaveText('Upravit registraci');await expect(submit).toContainText('Uložit změny');
 if(width===390){
  // The only add action for a saved plan is its car tile. The editor must
  // return there, then restore the normal Edit button when opened from it.
  await modal.getByRole('button',{name:'Zavřít',exact:true}).click();
  await expect(modal).toBeHidden();
  await expect(noCarAction).toBeFocused();
  await expect(noCarAction).toBeInViewport();
  await editPlan.click();
  await expect(modal).toBeVisible();
  await expect(form.locator('[name="carId"]')).toHaveValue(r.db.prepare("SELECT id FROM cars WHERE nickname='Planner E36'").get().id);
 }
 if(width===390){const clickScroll=await stableScroll(page);const beforeClose=await editPlan.evaluate(el=>({scrollY,top:el.getBoundingClientRect().top,height:document.documentElement.scrollHeight,locked:document.documentElement.classList.contains('reservation-change-planner-open'),geometry:[...document.querySelectorAll('.member-content,.member-agenda-head,.reservation-status-card,.reservation-unified-card,.reservation-hero-strip,.reservation-summary,.reservation-preliminary-detail,.member-plan-actions,[data-member-plan-open]')].map(n=>{const r=n.getBoundingClientRect(),c=getComputedStyle(n);return{selector:n.className,top:r.top,height:r.height,width:r.width,font:c.fontSize,line:c.lineHeight,transform:c.transform,margin:c.margin,padding:c.padding}}),client:document.documentElement.clientWidth}));await form.locator('[name="note"]').fill('Neuložená změna');await modal.getByRole('button',{name:'Zavřít',exact:true}).click();await expect(modal).toBeHidden();await expect(editPlan).toBeFocused();const settledScroll=await stableScroll(page),afterClose=await editPlan.evaluate(el=>({scrollY,top:el.getBoundingClientRect().top,height:document.documentElement.scrollHeight,locked:document.documentElement.classList.contains('reservation-change-planner-open'),geometry:[...document.querySelectorAll('.member-content,.member-agenda-head,.reservation-status-card,.reservation-unified-card,.reservation-hero-strip,.reservation-summary,.reservation-preliminary-detail,.member-plan-actions,[data-member-plan-open]')].map(n=>{const r=n.getBoundingClientRect(),c=getComputedStyle(n);return{selector:n.className,top:r.top,height:r.height,width:r.width,font:c.fontSize,line:c.lineHeight,transform:c.transform,margin:c.margin,padding:c.padding}}),client:document.documentElement.clientWidth}));await info.attach('planner-return-position',{body:JSON.stringify({clickScroll,settledScroll,beforeClose,afterClose}),contentType:'application/json'});expect(Math.abs(afterClose.top-beforeClose.top)).toBeLessThanOrEqual(1);await expect(editPlan).toBeInViewport();await editPlan.click()}
 await form.locator('[name="note"]').fill('Upravený zájem');await submit.click();await expect(page.locator('[data-preliminary-copy]')).toHaveText('Až otevřeme registrace, dáme Ti vědět a registraci dokončíš.');
 await expect.poll(()=>JSON.parse(r.db.prepare('SELECT preferences_json FROM preliminary_reservations').get().preferences_json).note).toBe('Upravený zájem');
 expect(r.db.prepare('SELECT COUNT(*) n FROM preliminary_reservations').get().n).toBe(1);page.once('dialog',dialog=>dialog.accept());await page.locator('[data-preliminary-cancel]').click();await expect(page.locator('[data-member-plan-title]')).toHaveText('Přehled ubytování');expect(r.db.prepare('SELECT status FROM preliminary_reservations').get().status).toBe('cancelled');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expectNoUnexpectedClientErrors(observations);await page.close();r.db.close();
});

test('PLAN handoff never overwrites silently and open registration keeps failed conversion active',async({page})=>{
 const observations=await prepareE2ePage(page,{authenticated:true,registrationOpen:false,cars:[]}),r=memberRuntime();r.db.exec("DELETE FROM reservations;DELETE FROM preliminary_reservations;UPDATE events SET registration_status='closed' WHERE id='e';INSERT INTO event_preliminary_settings(event_id,enabled,write_token) VALUES('e',1,'fixture')");
 const handoff={version:1,source:'weekend-planner',draftId:'11111111-1111-4111-8111-111111111111',eventId:'e',eventYear:2026,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),arrival:'Pátek',departure:'Neděle',nights:2,attendanceType:'full_weekend',crew:1,accommodation:'Bez ubytování',accommodationUnits:0,showShine:'Ano'};let serverDraft=handoff;
 const active={eventId:'e',revision:0,carId:null,arrival:'Pátek',departure:'Neděle',crew:1,crewDetails:[],accommodation:'Bez ubytování',accommodationOptionId:null,accommodationUnits:0,showShine:'Ne',note:'Původní plán'};await putPreliminaryReservation(new Request('https://api.e36united.cz/api/preliminary-reservations/current',{method:'PUT',body:JSON.stringify(active)}),r.env,{uid:'m'},origin);
 await page.route('https://api.e36united.cz/api/planner-draft**',route=>{if(route.request().method()==='DELETE')serverDraft=null;return route.fulfill({status:200,headers,json:{ok:true,draft:route.request().method()==='GET'?serverDraft:null}})});
 await page.route('https://api.e36united.cz/api/{preliminary-reservations,reservations}/current',async route=>{const q=route.request();if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});const prelim=q.url().includes('/preliminary-reservations/'),response=prelim?(q.method()==='GET'?await getPreliminaryReservation(r.env,{uid:'m'},origin):await putPreliminaryReservation(incoming(q),r.env,{uid:'m'},origin)):q.method()==='GET'?await getCurrentReservation(r.env,{uid:'m'},origin):await putCurrentReservation(incoming(q),r.env,{uid:'m'},origin);await fulfill(route,response)});
 await page.goto('/member.html?section=reservation');const intro=page.locator('[data-onboarding-intro-modal]');await expect(intro).toBeVisible();await intro.getByRole('button',{name:'Zavřít úvod'}).click();await expect(intro).toBeHidden();
 await expect(page.locator('[data-planner-handoff-decision]')).toBeVisible();expect(JSON.parse(r.db.prepare('SELECT preferences_json FROM preliminary_reservations').get().preferences_json).note).toBe('Původní plán');
 await page.locator('[data-planner-handoff-use]').click();const modal=page.locator('[data-member-planner-modal]');await expect(modal).toBeVisible();await expect(modal.locator('[name="showshine"]')).toHaveValue('Ano');expect(r.db.prepare('SELECT COUNT(*) n FROM preliminary_reservations').get().n).toBe(1);
 await modal.locator('[data-reservation-submit]').click();await expect(modal).toBeHidden();expect(serverDraft).toBeNull();expect(r.db.prepare('SELECT COUNT(*) n FROM preliminary_reservations').get().n).toBe(1);
 r.db.exec("UPDATE events SET registration_status='open' WHERE id='e'");await page.reload();await expect(page.locator('[data-planner-handoff]')).toBeHidden();await expect(page.locator('[data-preliminary-copy]')).toHaveText('Registrace jsou otevřené.');if(process.env.E36_REVIEW_SCREENSHOTS)await page.screenshot({path:'docs/review/member-plan-registration-open-desktop.png',fullPage:true});
 await page.locator('[data-member-plan-open]').click();await expect(modal.locator('[data-reservation-submit]')).toContainText('Odeslat ke schválení');
 const submit=modal.locator('[data-reservation-submit]');
 await expect(submit).toBeDisabled();
 await expect(modal.locator('[data-car-required]')).toContainText('Bez auta nejde registraci dokončit.');
 await expect(modal.getByRole('button',{name:/přidat auto/i})).toHaveCount(1);
 await modal.locator('[data-reservation-form]').evaluate(form=>form.requestSubmit());
 await expect(modal.locator('[data-member-planner-add-car]')).toBeFocused();
 await expect(modal.locator('[data-reservation-form-status]')).toBeHidden();
 await expect(submit).toBeDisabled();
 expect(r.db.prepare("SELECT status FROM preliminary_reservations").get().status).toBe('active');expect(r.db.prepare('SELECT COUNT(*) n FROM reservations').get().n).toBe(0);expectNoUnexpectedClientErrors(observations);await page.close();r.db.close();
});

test('PLAN handoff stays a draft until an explicit save creates the active plan',async({page})=>{
 const observations=await prepareE2ePage(page,{authenticated:true,registrationOpen:false,preliminaryEnabled:true,cars:[]});
 const handoff={version:1,source:'weekend-planner',draftId:'22222222-2222-4222-8222-222222222222',eventId:'united-2026',eventYear:2026,createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+86400000).toISOString(),arrival:'Pátek',departure:'Neděle',nights:2,attendanceType:'full_weekend',crew:1,accommodation:'Bez ubytování',accommodationUnits:0,showShine:'Ano'};
 await page.route('https://api.e36united.cz/api/planner-draft**',route=>route.fulfill({status:200,headers,json:{ok:true,draft:handoff}}));
 await page.goto(`/member.html?section=reservation&draft=${handoff.draftId}`);const intro=page.locator('[data-onboarding-intro-modal]');await expect(intro).toBeVisible();await intro.getByRole('button',{name:'Zavřít úvod'}).click();await expect(intro).toBeHidden();
 await expect(page.locator('[data-planner-handoff]')).toBeHidden();const save=page.locator('[data-member-plan-open]');await expect(save).toBeEnabled();await expect(save).toContainText('Dokončit předběžnou registraci');expect(observations.preliminaryWrites).toHaveLength(0);
 await save.click();const modal=page.locator('[data-member-planner-modal]');await expect(modal).toBeVisible();await modal.locator('[data-reservation-submit]').click();await expect(modal).toBeHidden();await expect(page.locator('[data-preliminary-copy]')).toHaveText('Až otevřeme registrace, dáme Ti vědět a registraci dokončíš.');expect(observations.preliminaryWrites).toHaveLength(1);expect(observations.reservationWrites).toHaveLength(0);expectNoUnexpectedClientErrors(observations);await page.close();
});

test('PLAN disabled configuration never presents a draft as saved',async({page})=>{
 const observations=await prepareE2ePage(page,{authenticated:true,registrationOpen:false,cars:[]});await page.goto('/member.html?section=reservation');const intro=page.locator('[data-onboarding-intro-modal]');await expect(intro).toBeVisible();await intro.getByRole('button',{name:'Zavřít úvod'}).click();
 const state=page.locator('[data-reservation-workbench]');await expect(state).toContainText('Registrace na E36 United 2026 nyní nejsou otevřené.');await expect(state).not.toContainText('MÁŠ PŘEDBĚŽNOU REGISTRACI.');await expect(page.locator('[data-member-plan-open]')).toBeHidden();await expect(page.locator('[data-reservation-form]')).toBeHidden();expectNoUnexpectedClientErrors(observations);await page.close();
});

test('PRELIMINARY Admin separate empty/list/count and explicit event setting use existing coordinator',async({page})=>{
 const c=await commandFixture(page);
 await page.route('https://api.e36united.cz/api/admin/preliminary-reservations**',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  await fulfill(route,await listAdminPreliminaryReservations(c.r.env,new URL(route.request().url()),origin));
 });
 await page.route('https://api.e36united.cz/api/admin/events/*/preliminary-settings',async route=>{
  if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
  await fulfill(route,await savePreliminarySettings(incoming(route.request()),c.r.env,{uid:'a'},'e',origin));
 });
 await page.goto('/admin.html?section=reservations&view=preliminary&event=e');
 const panel=page.locator('[data-admin-panel="preliminary"]');await expect(panel).toBeVisible();await expect(panel).toContainText('Zatím žádné předběžné registrace.');
 await panel.locator('[data-preliminary-setting]').click();await expect(panel.locator('[data-admin-preliminary-setting-state]')).toHaveText('Povolený');
 const before=c.r.db.prepare('SELECT COUNT(*) n FROM reservations').get().n;
 c.r.db.exec(`INSERT INTO preliminary_reservations(id,event_id,member_id,status,preferences_json) VALUES('interest','e','a','active','{"carId":"fixture-car","arrival":"Sobota","crew":1,"crewDetails":[],"accommodation":"Bez ubytování","accommodationUnits":0,"showShine":"Možná","note":"Pouze zájem"}')`);
 await page.reload();await expect(page.locator('[data-admin-preliminary-count]')).toHaveText('1');
 await panel.locator('details summary').click();await expect(panel).toContainText('Pouze zájem');expect(c.r.db.prepare('SELECT COUNT(*) n FROM reservations').get().n).toBe(before);
 expectNoUnexpectedClientErrors(c.observations);await page.close();c.r.db.close();
});
