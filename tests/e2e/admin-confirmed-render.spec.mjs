import {test,expect} from '@playwright/test';
import {commandFixture} from './command-fixture.mjs';
import {ADMIN_MODULE_RELEASES} from '../../scripts/admin-module-releases.mjs';

const state=page=>page.evaluate(async token=>{
  const {adminState:s}=await import(`/admin/state.js?v=${token}`);
  return {detail:s.reservationDetail,items:s.reservationItems,selected:s.selectedReservationId};
},ADMIN_MODULE_RELEASES['admin/state.js']);
function barrier(){let release,arrive;return {gate:new Promise(r=>release=r),arrived:new Promise(r=>arrive=r),release:()=>release(),arrive:()=>arrive()};}
async function open(page,c){
  c.r.db.exec("UPDATE reservations SET status='pending' WHERE id='r'; UPDATE gallery_submissions SET status='pending' WHERE id='g'; UPDATE united_history_claims SET attendance_status='pending' WHERE id='h'");
  await page.goto('/admin.html?section=dashboard&event=e');
  await expect(page.locator('[data-dashboard-edit]')).toBeEnabled();
  await page.locator('[data-command-reservation="r"]').click();
  await expect(page.locator('[data-review-action="approved"]')).toBeVisible();
  await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');
}

test('CONFIRMED dashboard empty list + delayed detail + clean focus keeps status and actions current',async({page},info)=>{
  const c=await commandFixture(page),b=barrier();let hold=false;
  await page.route(url=>url.pathname.endsWith('/reservations')&&url.searchParams.get('id')==='r',async route=>{
    if(hold&&route.request().method()==='GET'){b.arrive();await b.gate;}await route.fallback();
  });
  try{
    await open(page,c);expect((await state(page)).items).toEqual([]);
    const drawer=page.locator('[data-reservation-drawer]'),note=drawer.locator('[data-review-note]');
    const before=c.calls.filter(p=>p.includes('/summary')).length;
    hold=true;await drawer.locator('[data-review-action="approved"]').click();await b.arrived;
    await note.click();b.release();
    await expect.poll(()=>c.r.db.prepare("SELECT status FROM reservations WHERE id='r'").get().status).toBe('approved');
    await expect.poll(async()=>(await state(page)).detail.status).toBe('approved');
    await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');
    // The original 7000ms assertion stays unchanged; no blur, forced click or retry.
    await expect(drawer.locator('[data-review-action="approved"]')).toHaveCount(0);
    await expect(note).toBeFocused();await expect(note).toHaveValue('');
    await expect(drawer.locator('[data-command-reservation-status]')).toContainText('Schválená');
    expect(c.calls.filter(p=>p.includes('/summary')).length).toBe(before+1);
    expect(c.writes.map(w=>w.component)).toEqual(['reservation']);
    for(const[name,value]of [['reservations','1'],['dashboard','4'],['photos','1'],['history','1']])await expect(page.locator(`.admin-section-nav [data-command-badge="${name}"]`)).toHaveText(value);
    await page.setViewportSize({width:1440,height:1900});await expect(note).toBeFocused();
    const header=await drawer.locator('article > header').boundingBox(),member=await drawer.locator('.admin-reservation-drawer-grid > section').first().boundingBox();expect(header.y).toBeLessThan(member.y);
    await drawer.locator('.admin-reservation-drawer-panel').evaluate(n=>n.scrollTo(0,0));await expect(note).toBeFocused();
    await page.screenshot({path:info.outputPath('confirmed-focused-detail.png')});
    expect(c.observations.pageErrors).toEqual([]);expect(c.observations.unhandledApi).toEqual([]);
  }finally{b.release();c.r.db.close();}
});

test('CONFIRMED reservation request compares the proposal and records the public Admin decision',async({page})=>{
  const c=await commandFixture(page),original={arrival:'Pátek',attendanceType:'full_weekend',crew:2,accommodation:'Chatka',accommodationOptionId:'cab',accommodationUnits:2,showShine:'Ano',note:'',amountDueCzk:1000,amountPaidCzk:200},proposed={arrival:'Sobota',attendanceType:'saturday_only',crew:3,accommodation:'Chatka',accommodationOptionId:'cab',accommodationUnits:3,showShine:'Ne',note:'Změna',amountDueCzk:0};
  let hold=false;const b=holdResponse(c,request=>hold&&request.method()==='GET'&&new URL(request.url()).pathname.startsWith('/api/admin/'));
  c.r.db.exec("UPDATE reservations SET arrival='Pátek',crew=2,accommodation='Chatka',show_shine='Ano',note=NULL,admission_czk=0,attendance_type='full_weekend',accommodation_units=2,amount_due_czk=1000,amount_paid_czk=200,status='approved' WHERE id='r'");
  c.r.db.prepare("INSERT INTO reservation_requests(id,reservation_id,member_id,request_type,status,original_json,proposed_json,member_note) VALUES('request-ui','r','m','change','pending',?,?,?)").run(JSON.stringify(original),JSON.stringify(proposed),'Prosím o změnu.');
  try{
    await page.goto('/admin.html?section=reservations&event=e');await expect(page.locator('[data-reservation-list]')).toBeVisible();
    await page.locator('[data-reservation-open="r"]').last().click();
    const drawer=page.locator('[data-reservation-drawer]'),request=drawer.locator('[data-reservation-request-id="request-ui"]');
    await expect(request).toBeVisible();await expect(request.locator('.admin-kicker').first()).toContainText('AKTUÁLNÍ ŽÁDOST');await expect(request).toContainText('Prosím o změnu.');
    const changes=await request.locator('tbody tr').evaluateAll(rows=>rows.map(row=>[...row.cells].map(cell=>(cell.textContent||'').trim().replace(/\s+/g,' '))));
    expect(changes).toEqual([
      ['Příjezd','Pátek','Sobota'],
      ['Posádka','2','3'],
      ['Ubytované osoby','2','3'],
      ['Show & Shine','Ano','Ne'],
      ['Poznámka','—','Změna'],
      ['Cena','1 000 Kč','0 Kč'],
    ]);
    const capacity=request.locator('[data-request-capacity]');await expect(capacity).toBeVisible();await expect(capacity).toContainText('KAPACITA PŘI SCHVÁLENÍ');
    const capacityValues=await capacity.locator('dl > div').evaluateAll(rows=>rows.map(row=>[(row.querySelector('dt')?.textContent||'').trim(),(row.querySelector('dd')?.textContent||'').trim().replace(/\s+/g,' ')]));
    expect(capacityValues).toEqual([['Celkem','8'],['Aktuálně obsazeno','1'],['Aktuálně volno','7'],['Tato registrace','1'],['Návrh','3'],['Čistý rozdíl','+2'],['Po schválení','3 obsazeno · 5 volno']]);
    const validReservation=drawer.locator('.admin-reservation-drawer-grid');
    await expect(validReservation).toBeVisible();expect(await request.evaluate((panel,details)=>Boolean(panel.compareDocumentPosition(details)&Node.DOCUMENT_POSITION_FOLLOWING),await validReservation.elementHandle())).toBe(true);
    const currentStay=await validReservation.locator('.command-stay').evaluate(section=>Object.fromEntries([...section.querySelectorAll('dl > div')].map(row=>[row.querySelector('dt')?.textContent.trim(),row.querySelector('dd')?.textContent.trim()])));
    expect(currentStay).toMatchObject({Příjezd:'Pátek','Počet osob':'2'});await expect(validReservation.locator('.admin-drawer-accommodation')).toContainText('2 osob · 1× Chatka');
    await request.locator('[data-request-admin-comment]').fill('Změna je v pořádku.');hold=true;await request.locator('[data-request-decision="approved"]').click();await b.arrived;
    await expect.poll(()=>c.r.db.prepare("SELECT status FROM reservation_requests WHERE id='request-ui'").get().status).toBe('approved');
    expect(c.r.db.prepare("SELECT arrival,crew,show_shine,note,amount_due_czk FROM reservations WHERE id='r'").get()).toEqual({arrival:'Sobota',crew:3,show_shine:'Ne',note:'Změna',amount_due_czk:0});
    await expect(request).toHaveCount(0);
    b.release();const history=drawer.locator('.admin-reservation-history');await expect(history).toContainText('Žádost schválena');await expect(history).toContainText('Změna je v pořádku.');
    const updatedStay=await drawer.locator('.command-stay').evaluate(section=>Object.fromEntries([...section.querySelectorAll('dl > div')].map(row=>[row.querySelector('dt')?.textContent.trim(),row.querySelector('dd')?.textContent.trim()])));
    expect(updatedStay).toMatchObject({Příjezd:'Sobota','Počet osob':'3'});await expect(drawer.locator('.admin-drawer-accommodation')).toContainText('3 osob · 1× Chatka');await expect(drawer.locator('.admin-reservation-drawer-notes p')).toHaveText('Změna');
    expect(c.writes.map(item=>item.component)).toContain('reservation-request');clean(c);
  }finally{b.release();c.r.db.close()}
});

test('CONFIRMED reservation notes save independently, clear cleanly and keep history last',async({page},info)=>{
 const c=await commandFixture(page);
 c.r.db.exec("UPDATE reservations SET status='approved',review_note='Původní interní',arrival='Pátek',crew=2,amount_due_czk=1000,amount_paid_czk=200; INSERT INTO reservation_member_comments(reservation_id,member_comment,updated_by) VALUES('r','Původní zpráva','a');");
 const add=c.r.db.prepare("INSERT INTO admin_actions(id,admin_member_id,action_type,entity_type,entity_id,note,created_at) VALUES(?, 'a','reservation_status_changed','reservation','r',?,?)");for(let index=0;index<18;index++)add.run(`history-${index}`,`Historie ${index+1}`,`2026-08-${String(index+1).padStart(2,'0')} 12:00:00`);
 try{
  await page.goto('/admin.html?section=reservations&event=e');await page.locator('[data-reservation-open="r"]').last().click();const drawer=page.locator('[data-reservation-drawer]'),card=drawer.locator('article[data-reservation-id="r"]'),history=drawer.locator('.admin-reservation-history'),actions=drawer.locator('.admin-reservation-status-actions');
  await expect(history).toBeVisible();expect(await actions.evaluate((current,last)=>Boolean(current.compareDocumentPosition(last)&Node.DOCUMENT_POSITION_FOLLOWING),await history.elementHandle())).toBe(true);const pairedRows=await card.locator('.admin-reservation-drawer-grid').evaluate(grid=>{const sections=[...grid.children].filter(child=>child.matches('section'));return[[0,1],[2,3],[4,5],[6,7]].map(pair=>pair.map(index=>{const box=sections[index].getBoundingClientRect();return{y:box.y,height:box.height,visible:box.width>0&&box.height>0}}))});expect(pairedRows.map(row=>row.map(item=>item.visible))).toEqual([[true,true],[true,true],[true,true],[true,true]]);for(let index=0;index<pairedRows.length;index++){const[left,right]=pairedRows[index];expect(Math.abs(left.y-right.y)).toBeLessThanOrEqual(1);expect(Math.abs(left.height-right.height)).toBeLessThanOrEqual(1);if(index)expect(left.y).toBeGreaterThanOrEqual(pairedRows[index-1][0].y+pairedRows[index-1][0].height)}await drawer.locator('.admin-reservation-drawer-panel').evaluate(panel=>{panel.scrollTop=0});await page.screenshot({path:info.outputPath('admin-reservation-detail-desktop.png'),fullPage:true});await page.setViewportSize({width:390,height:844});expect(await card.locator('.admin-reservation-drawer-grid').evaluate(grid=>getComputedStyle(grid).gridTemplateColumns.split(' ').length)).toBe(1);expect(await drawer.locator('.admin-reservation-drawer-panel').evaluate(panel=>panel.scrollWidth<=panel.clientWidth)).toBe(true);await page.setViewportSize({width:1280,height:720});
  await card.locator('[data-review-note]').fill('Nová interní');await card.locator('[data-reservation-member-comment]').fill('Nová zpráva pro člena');await card.locator('[data-reservation-notes-save]').click();
  await expect.poll(()=>c.r.db.prepare("SELECT status,review_note FROM reservations WHERE id='r'").get()).toEqual({status:'approved',review_note:'Nová interní'});expect(c.r.db.prepare("SELECT member_comment FROM reservation_member_comments WHERE reservation_id='r'").get().member_comment).toBe('Nová zpráva pro člena');
  expect(c.r.db.prepare("SELECT action_type FROM admin_actions WHERE entity_id='r' ORDER BY created_at DESC,id DESC LIMIT 1").get().action_type).toBe('reservation_notes_changed');
  const widths=await card.evaluate(node=>{const card=node.getBoundingClientRect(),history=node.querySelector('.admin-reservation-history').getBoundingClientRect();return{card:card.width,history:history.width}});expect(Math.abs(widths.card-widths.history)).toBeLessThan(60);
  await drawer.locator('.admin-reservation-drawer-panel').evaluate(panel=>{panel.scrollTop=panel.scrollHeight});await expect(history.locator('li').last()).toBeVisible();
  await page.screenshot({path:info.outputPath('admin-reservation-long-history.png'),fullPage:true});
  let unexpectedDialog=false;const noDialog=dialog=>{unexpectedDialog=true;void dialog.dismiss()};page.on('dialog',noDialog);await drawer.locator('[data-reservation-drawer-close]:not(.admin-reservation-drawer-backdrop)').click();await expect(drawer).toBeHidden();page.off('dialog',noDialog);expect(unexpectedDialog).toBe(false);
  await page.locator('[data-reservation-open="r"]').last().click();await expect(card.locator('[data-reservation-member-comment]')).toHaveValue('Nová zpráva pro člena');await card.locator('[data-review-note]').fill('');await card.locator('[data-reservation-member-comment]').fill('');await card.locator('[data-reservation-notes-save]').click();await expect.poll(()=>c.r.db.prepare("SELECT member_comment FROM reservation_member_comments WHERE reservation_id='r'").get().member_comment).toBe('');
  await card.locator('[data-review-note]').fill('Neuložený text');const warning=page.waitForEvent('dialog'),closing=drawer.locator('[data-reservation-drawer-close]:not(.admin-reservation-drawer-backdrop)').click();const dialog=await warning;expect(dialog.message()).toContain('Zahodit rozepsané změny');await dialog.dismiss();await closing;await expect(drawer).toBeVisible();
  expect(c.writes.map(item=>item.component)).toEqual(['reservation','reservation']);clean(c);
 }finally{c.r.db.close()}
});

for(const theme of ['light','dark'])test(`2027 reservation services preserve paired detail layout ${theme}`,async({page},info)=>{
 await page.addInitScript(theme=>{if(window===window.top)localStorage.setItem('e36UnitedAppearance',theme)},theme);
 const c=await commandFixture(page);
 c.r.db.exec("INSERT INTO events(id,year,title,starts_on,ends_on) VALUES('united-2027',2027,'United 2027','2027-06-11','2027-06-13'); UPDATE reservations SET event_id='united-2027' WHERE id='r'");
 try{
  await page.goto('/admin.html?section=reservations&event=united-2027');
  await page.locator('[data-reservation-open="r"]').last().click();
  const drawer=page.locator('[data-reservation-drawer]'),grid=drawer.locator('.admin-reservation-drawer-grid');
  await expect(grid.locator('> section')).toHaveCount(8);
  await expect(grid.locator('> :not(section)')).toHaveCount(0);
  await expect(grid.locator('.admin-drawer-accommodation [data-unit-allocation]')).toContainText('2 osoby');
  await expect(drawer.locator('.admin-payment-editor [data-meal-actions]')).toBeVisible();
  await expect(drawer.locator('.admin-payment-editor')).toContainText('30216761');
  const rows=await grid.locator('> section').evaluateAll(sections=>sections.map(section=>{const r=section.getBoundingClientRect();return {y:r.y,height:r.height}}));
  for(let i=0;i<rows.length;i+=2){expect(Math.abs(rows[i].y-rows[i+1].y)).toBeLessThanOrEqual(1);expect(Math.abs(rows[i].height-rows[i+1].height)).toBeLessThanOrEqual(1)}
  await drawer.locator('.admin-reservation-drawer-panel').evaluate(panel=>panel.scrollTop=0);
  await page.screenshot({path:info.outputPath('2027-reservation-desktop.png')});
  await page.setViewportSize({width:390,height:844});
  expect(await drawer.locator('.admin-reservation-drawer-panel').evaluate(panel=>panel.scrollWidth<=panel.clientWidth)).toBe(true);
  await page.screenshot({path:info.outputPath('2027-reservation-mobile.png')});
  clean(c);
 }finally{c.r.db.close()}
});

function holdResponse(c,predicate){const b=barrier();c.response=async({request,response})=>{if(predicate(request)){b.arrive();await b.gate;}return response};return b;}
const article=page=>page.locator('[data-reservation-drawer-content] article');
const approved=page=>page.locator('[data-review-action="approved"]');
const note=page=>page.locator('[data-review-note]');
const amount=page=>page.locator('[data-payment-amount]');
function clean(c){expect(c.observations.pageErrors).toEqual([]);expect(c.observations.unhandledApi).toEqual([]);expect(c.observations.consoleErrors.filter(e=>!c.failures.has(e.url)||!/Failed to load resource|Fetch API cannot load|net::ERR/.test(e.text))).toEqual([]);}

test('CONFIRMED partial approval applies before GET and preserves unrelated payment draft, media and selected car',async({page})=>{
 const c=await commandFixture(page);let hold=false;
 c.r.db.exec("UPDATE reservations SET car_id='c2',car_model='BMW 325i' WHERE id='r'; INSERT INTO car_photos(id,car_id,r2_key) VALUES('selected','c2','synthetic/selected')");
 const b=holdResponse(c,q=>hold&&q.method()==='GET'&&new URL(q.url()).searchParams.get('id')==='r');
 try{
  await open(page,c);const before=(await state(page)).detail;await amount(page).fill('777');hold=true;
  await approved(page).click();await b.arrived;
  await expect(approved(page)).toHaveCount(0);await expect(amount(page)).toHaveValue('777');
  const current=(await state(page)).detail;expect(current.status).toBe('approved');expect(current.reviewContext).toEqual(before.reviewContext);expect(current.payment).toEqual(before.payment);expect(current.carSnapshot).toEqual(before.carSnapshot);
  await expect(article(page)).toHaveAttribute('data-operation-state','dirty');
  expect(c.r.db.prepare("SELECT amount_paid_czk n FROM reservations WHERE id='r'").get().n).toBe(200);
  b.release();await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');await expect(amount(page)).toHaveValue('777');clean(c);
 }finally{b.release();c.r.db.close();}
});

test('CONFIRMED payment preserves post-send note text, caret, selection, focus and scroll; deferred render flushes without GET',async({page},info)=>{
 const c=await commandFixture(page);const b=holdResponse(c,q=>q.method()==='PATCH');
 try{
  await open(page,c);await note(page).fill('neodeslaná poznámka');await amount(page).fill('600');await page.locator('[data-payment-save]').click();await b.arrived;
  await expect(article(page)).toHaveAttribute('data-operation-state','saving');
  await note(page).fill('další text během čekání');await note(page).evaluate(n=>n.setSelectionRange(2,8,'forward'));
  const scroll=await page.locator('.admin-reservation-drawer-panel').evaluate(n=>n.scrollTop);
  b.release();await expect(article(page)).toHaveAttribute('data-operation-state','dirty');await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');
  await expect(note(page)).toBeFocused();await expect(note(page)).toHaveValue('další text během čekání');expect(await note(page).evaluate(n=>[n.selectionStart,n.selectionEnd,n.selectionDirection])).toEqual([2,8,'forward']);
  expect(await page.locator('.admin-reservation-drawer-panel').evaluate(n=>n.scrollTop)).toBe(scroll);
  expect((await state(page)).detail.payment.amountPaidCzk).toBe(600);expect(c.writes.map(w=>w.component)).toEqual(['payment']);
  const reads=c.calls.length;await note(page).fill('');
  // Clean but still focused: readonly state is current, full render stays deferred.
  await expect(article(page)).toHaveAttribute('data-render-pending','true');
  await page.locator('[data-reservation-drawer-close]:not(.admin-reservation-drawer-backdrop)').focus();
  await expect(article(page)).not.toHaveAttribute('data-render-pending','true');expect(c.calls.length).toBe(reads);
  await expect(amount(page)).toHaveValue('600');clean(c);
 }finally{b.release();c.r.db.close();}
});

test('CONFIRMED approval only confirms the sent note, not text typed while saving',async({page})=>{
 const c=await commandFixture(page),b=holdResponse(c,q=>q.method()==='PATCH');
 try{
  await open(page,c);await note(page).fill('odeslaný text');await approved(page).click();await b.arrived;
  await note(page).fill('novější neodeslaný text');b.release();await expect(approved(page)).toHaveCount(0);
  await expect(note(page)).toHaveValue('novější neodeslaný text');await expect(article(page)).toHaveAttribute('data-operation-state','dirty');
  expect(c.r.db.prepare("SELECT review_note n FROM reservations WHERE id='r'").get().n).toBe('odeslaný text');
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.includes('.draft.reservation:r')).map(k=>JSON.parse(sessionStorage[k]).delta))).toEqual([{':reviewNote':'novější neodeslaný text'}]);clean(c);
 }finally{b.release();c.r.db.close();}
});

test('CONFIRMED older detail response arriving after the command cannot roll back its revision',async({page})=>{
 const c=await commandFixture(page),b=barrier();let hold=false,captured=false;
 c.response=async({request,response})=>{if(hold&&!captured&&request.method()==='GET'&&new URL(request.url()).searchParams.get('id')==='r'){captured=true;b.arrive();await b.gate;}return response};
 try{
  await open(page,c);hold=true;await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await b.arrived;
  await approved(page).click();await expect(approved(page)).toHaveCount(0);const revision=(await state(page)).detail.revision;
  b.release();await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');
  expect((await state(page)).detail.revision).toBeGreaterThanOrEqual(revision);expect((await state(page)).detail.status).toBe('approved');await expect(approved(page)).toHaveCount(0);clean(c);
 }finally{b.release();c.r.db.close();}
});

for(const lost of [false,true])test('CONFIRMED '+(lost?'lost response recovery':'receipt-only replay')+' revalidates without invented data or second write',async({page})=>{
 const c=await commandFixture(page),b=barrier();let detailHold=false;
 c.response=async({request,response})=>{
  if(request.method()==='PATCH'){detailHold=true;if(lost)return null;const value=await response.json();return Response.json({ok:true,replayed:true,operation:value.operation});}
  if(detailHold&&request.method()==='GET'&&new URL(request.url()).searchParams.get('id')==='r'){b.arrive();await b.gate;}return response;
 };
 try{
  await open(page,c);await approved(page).click();
  if(lost){await expect(article(page)).toHaveAttribute('data-operation-state','outcome_unknown');await article(page).getByRole('button',{name:'Ověřit výsledek',exact:true}).click();}
  await b.arrived;expect((await state(page)).detail.status).toBe('pending');expect(c.writes).toHaveLength(1);
  b.release();await expect(approved(page)).toHaveCount(0);expect((await state(page)).detail.status).toBe('approved');expect(c.writes).toHaveLength(1);clean(c);
 }finally{b.release();c.r.db.close();}
});

for(const exit of ['close','other-reservation','event','logout'])test('CONFIRMED late command cannot paint after '+exit,async({page})=>{
 const c=await commandFixture(page),b=holdResponse(c,q=>q.method()==='PATCH');
 try{
  await open(page,c);await approved(page).click();await b.arrived;
  await page.locator('[data-reservation-drawer-close]:not(.admin-reservation-drawer-backdrop)').click();await expect(page.locator('[data-reservation-drawer]')).toBeHidden();
  if(exit==='other-reservation'){await page.locator('[data-command-reservation="pending"]').click();await expect(article(page)).toHaveAttribute('data-reservation-id','pending');}
  if(exit==='event')await page.locator('[data-event-select]').selectOption('old');
  if(exit==='logout')await page.locator('[data-logout]').filter({visible:true}).first().click();
  b.release();
  if(exit==='other-reservation'){await expect(article(page)).toHaveAttribute('data-reservation-id','pending');await expect(approved(page)).toHaveCount(1);expect((await state(page)).detail.id).toBe('pending');}
  else await expect(page.locator('[data-reservation-drawer]')).toBeHidden();
  if(exit==='event')expect((await state(page)).detail).toBeNull();
  if(exit==='logout'){await expect(page.locator('[data-admin-view]')).toBeHidden();expect((await state(page)).items).toEqual([]);}
  expect(c.writes).toHaveLength(1);clean(c);
 }finally{b.release();c.r.db.close();}
});

test('CONFIRMED history approval preserves the other component draft and updates readonly decisions',async({page})=>{
 const c=await commandFixture(page),b=holdResponse(c,q=>q.method()==='PATCH');
 try{
  c.r.db.exec("UPDATE united_history_claims SET attendance_status='pending',sns_status='pending'");
  await page.goto('/admin.html?section=dashboard&event=e');await expect(page.locator('[data-dashboard-edit]')).toBeEnabled();
  await page.locator('[data-widget="approvals"] [data-dashboard-destination="history"]').click();const card=page.locator('[data-history-id="h"]');await card.locator('summary').click();
  const sns=card.locator('[data-history-review="sns"] textarea');await sns.fill('Neodeslaný S&S důvod');
  await card.locator('[data-history-review="attendance"] [data-history-action="approved"]').click();await b.arrived;
  await sns.click();await sns.evaluate(n=>n.setSelectionRange(2,6));b.release();
  await expect(card.locator('[data-history-review="attendance"] .admin-history-decision-head')).toContainText('Schváleno');
  await expect(card.locator('[data-history-review="attendance"] [data-history-action="approved"]')).toHaveCount(0);
  await expect(sns).toHaveValue('Neodeslaný S&S důvod');await expect(sns).toBeFocused();expect(await sns.evaluate(n=>[n.selectionStart,n.selectionEnd])).toEqual([2,6]);await expect(card).toHaveAttribute('data-operation-state','dirty');
  expect(c.r.db.prepare("SELECT sns_status s FROM united_history_claims WHERE id='h'").get().s).toBe('pending');expect(c.writes.map(w=>w.component)).toEqual(['attendance']);clean(c);
 }finally{b.release();c.r.db.close();}
});

test('CONFIRMED dashboard save keeps configuration edited after send instead of closing it',async({page})=>{
 const c=await commandFixture(page),b=holdResponse(c,q=>q.method()==='PUT');
 try{
  await page.goto('/admin.html?section=dashboard&event=e');await expect(page.locator('[data-dashboard-edit]')).toBeEnabled();await page.locator('[data-dashboard-edit]').click();
  await page.locator('[data-widget-toggle="recent"]').uncheck();await page.locator('[data-dashboard-save]').click();await b.arrived;
  await page.locator('[data-widget-toggle="trend"]').uncheck();b.release();
  const form=page.locator('[data-dashboard-preferences]');await expect(form).toHaveAttribute('data-operation-state','dirty');await expect(form).toBeVisible();
  await expect(page.locator('[data-widget-toggle="trend"]')).not.toBeChecked();await expect(page.locator('[data-widget-toggle="recent"]')).not.toBeChecked();
  expect(c.stored().value.compositions.preparation.widgets.some(w=>w.id==='trend')).toBe(true);expect(c.stored().value.compositions.preparation.widgets.some(w=>w.id==='recent')).toBe(false);expect(c.writes).toHaveLength(1);clean(c);
 }finally{b.release();c.r.db.close();}
});

for(const area of ['accommodation','event'])test('CONFIRMED '+area+' retains latest deferred projection and flushes after clean focus leaves without refetch',async({page})=>{
 const c=await commandFixture(page);
 try{
  await page.goto(`/admin.html?section=${area==='event'?'settings':'reservations'}&view=${area}&event=e`);
  const root=page.locator(area==='event'?'[data-event-settings-form]':'[data-accommodation-id="cab"]');
  if(area==='accommodation')await root.locator('[data-accommodation-disclosure="configuration"] > summary').click();
  const field=root.locator(area==='event'?'[name="reservationCapacity"]':'[name="name"]');await expect(field).toBeEnabled();await field.click();
  const old=await field.inputValue();
  c.r.db.exec(area==='event'?"UPDATE events SET reservation_capacity=321 WHERE id='e'":"UPDATE event_accommodation_options SET name='Nejnovější Chatka' WHERE id='cab'");
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect(root).toHaveAttribute('data-render-pending','true');await expect(field).toHaveValue(old);await expect(field).toBeFocused();
  await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');const reads=c.calls.length;
  await page.locator('.admin-section-nav [data-portal-target="dashboard"]').focus();
  await expect(root).not.toHaveAttribute('data-render-pending','true');await expect(field).toHaveValue(area==='event'?'321':'Nejnovější Chatka');expect(c.calls.length).toBe(reads);expect(c.writes).toEqual([]);clean(c);
 }finally{c.r.db.close();}
});

test('CONFIRMED gallery save retains post-send note and renders its confirmed status',async({page})=>{
 const c=await commandFixture(page),b=holdResponse(c,q=>q.method()==='PATCH');
 try{
  c.r.db.exec("UPDATE gallery_submissions SET status='pending' WHERE id='g'");
  await page.goto('/admin.html?section=community&view=gallery&event=e');await page.locator('[data-gallery-preview="g"]').click();
  const box=page.locator('[data-gallery-lightbox]'),input=box.locator('[data-gallery-review-note]');await input.fill('odesláno');await box.locator('[data-gallery-action="approved"]').click();await b.arrived;
  await input.fill('nový lokální text');b.release();await expect(box.locator('[data-gallery-action="approved"]')).toHaveCount(0);await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');await expect(input).toHaveValue('nový lokální text');await expect(input).toBeFocused();
  await expect(box.locator('article')).toHaveAttribute('data-operation-state','dirty');expect(c.r.db.prepare("SELECT review_note n FROM gallery_submissions WHERE id='g'").get().n).toBe('odesláno');expect(c.writes).toHaveLength(1);clean(c);
 }finally{b.release();c.r.db.close();}
});

test('CONFIRMED mark fully paid applies the explicit amount without creating a phantom draft',async({page})=>{
 const c=await commandFixture(page);
 try{
  await open(page,c);await page.locator('[data-payment-full]').click();
  await expect(amount(page)).toHaveValue('1000');await expect.poll(async()=>(await state(page)).detail.payment.amountPaidCzk).toBe(1000);
  expect(await page.evaluate(()=>Object.keys(sessionStorage).filter(k=>k.includes('.draft.reservation:r')))).toEqual([]);expect(c.writes.map(w=>w.component)).toEqual(['payment']);clean(c);
 }finally{c.r.db.close();}
});

test('CONFIRMED local accommodation photo remains protected during a read and is discarded only by explicit navigation',async({page})=>{
 const c=await commandFixture(page);
 try{
  await page.goto('/admin.html?section=reservations&view=accommodation&event=e');const card=page.locator('[data-accommodation-id="cab"]');
  await card.locator('[data-accommodation-photo-input]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jWZkAAAAASUVORK5CYII=','base64')});
  const preview=card.locator('[data-accommodation-photo-preview] img'),url=await preview.getAttribute('src');expect(url).toMatch(/^blob:/);
  c.r.db.exec("UPDATE event_accommodation_options SET name='Nová serverová hodnota' WHERE id='cab'");await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(card).toHaveAttribute('data-render-pending','true');await expect(card).toHaveAttribute('data-local-file','true');await expect(preview).toHaveAttribute('src',url);await expect(card.locator('h3')).toHaveText('Chatka');
  page.once('dialog',dialog=>dialog.accept());await page.locator('.admin-section-nav [data-portal-target="dashboard"]').click();await expect(page.locator('[data-admin-panel="dashboard"]')).toBeVisible();
  await expect(page.locator('[data-render-pending="true"]')).toHaveCount(0);expect(c.writes).toEqual([]);clean(c);
 }finally{c.r.db.close();}
});

test('CONFIRMED a blocked accommodation list must not rebase another still-unrendered card',async({page})=>{
 const c=await commandFixture(page);
 try{
  await page.goto('/admin.html?section=reservations&view=accommodation&event=e');const cab=page.locator('[data-accommodation-id="cab"]'),tent=page.locator('[data-accommodation-id="tent"]');await cab.locator('[data-accommodation-disclosure="configuration"] > summary').click();await cab.locator('[name="name"]').fill('místní koncept');
  const before=await tent.getAttribute('data-base-revision');c.r.db.exec("UPDATE event_accommodation_options SET name='Novější serverový stan' WHERE id='tent'");await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(cab).toHaveAttribute('data-render-pending','true');await expect(page.locator('[data-admin-freshness]')).toHaveAttribute('data-state','fresh');
  await expect(tent.locator('[name="name"]')).toHaveValue('Stan');await expect(tent).toHaveAttribute('data-base-revision',before);expect(c.writes).toEqual([]);clean(c);
 }finally{c.r.db.close();}
});
