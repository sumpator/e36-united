import {test,expect} from '@playwright/test';
import {commandFixture} from './command-fixture.mjs';
import {kitchenMeals,mealSettings} from '../../worker/domains/reservations/meals.js';

const event='united-2027',origin='https://e36united.cz';
async function setup(page){
  const c=await commandFixture(page);
  c.r.db.exec(`INSERT INTO events(id,year,title) VALUES('united-2027',2027,'United 2027');
    INSERT INTO event_accommodation_options(id,event_id,name,kind,inventory_mode,units_total,capacity_per_unit) VALUES('cab2027','united-2027','Zděná chatka','cabin','limited',20,4);
    INSERT INTO reservations(id,event_id,member_id,status,crew,meal_items,amount_due_czk,amount_paid_czk)
    VALUES('approved-one','united-2027','m','approved',2,'[{"day":"2027-06-12","kind":"breakfast","quantity":2}]',1000,250),
          ('approved-two','united-2027','n','approved',1,'[]',500,750),
          ('cancelled-three','united-2027','a','cancelled',1,'[]',0,800);`);
  for(const day of ['11','12','13'])for(const [kind,price] of [['breakfast',150],['lunch',164],['dinner',142]]){
    c.r.db.prepare('INSERT INTO event_meals VALUES(?,?,?,?,?,?)').run(event,'2027-06-'+day,kind,price,Number(day==='12'||day==='13'&&kind==='breakfast'),'2027-05-31T22:00:15.000Z');
  }
  const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,PUT,OPTIONS'};
  await page.route('https://api.e36united.cz/api/admin/events/united-2027/**',async route=>{
    const q=route.request();
    if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(!/\/(menu|kitchen)$/.test(q.url()))return route.fallback();
    const response=q.url().endsWith('/menu')
      ?await mealSettings(new Request(q.url(),{method:q.method(),body:q.postData()}),c.r.env,event,origin)
      :await kitchenMeals(c.r.env,event,origin);
    return route.fulfill({status:response.status,headers,body:await response.text()});
  });
  return c;
}

test('Payment coverage excludes inactive receipts and excess, and resets on year change',async({page})=>{
  const c=await setup(page);
  try{
    await page.goto('/admin.html?section=payments&event='+event);
    await expect(page.locator('[data-coverage]')).toHaveJSProperty('value',50);
    await expect(page.locator('[data-payment-total-applied]')).toHaveText('750 Kč');
    await expect(page.locator('[data-payment-total-paid]')).toHaveText('1 800 Kč');
    await expect(page.locator('[data-payment-total-remaining]')).toHaveText('750 Kč');
    await page.locator('[data-event-select]').selectOption('old');
    await expect(page.locator('[data-coverage-label]')).toHaveText('Bez předpisu');
    await expect(page.locator('[data-coverage]')).toBeHidden();
    expect(c.observations.pageErrors).toEqual([]);
  }finally{c.r.db.close()}
});

for(const width of [390,1440])test('Meal editor keeps unsaved rows separate and protects ordered portions '+width,async({page})=>{
  await page.setViewportSize({width,height:800});
  const c=await setup(page);
  try{
    await page.goto('/admin.html?section=accommodation&event='+event);
    const open=page.locator('[data-event-meal-settings]');
    await open.click();
    const dialog=page.getByRole('dialog',{name:'Nabídka stravování'});
    const forms=dialog.locator('form');
    await expect(forms).toHaveCount(9);
    await expect(forms.locator('.meal-kind')).toHaveText(Array(3).fill(['Snídaně','Oběd','Večeře']).flat());
    expect(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth&&d.querySelector('.meal-pane').scrollWidth<=d.querySelector('.meal-pane').clientWidth)).toBe(true);
    await expect(forms.first().getByRole('button')).toBeDisabled();
    await forms.nth(1).getByRole('checkbox').check();
    await forms.nth(2).getByRole('spinbutton').fill('151');
    await forms.nth(1).getByRole('button').click();
    await expect(forms.nth(1)).toContainText('Uloženo');
    expect(c.r.db.prepare("SELECT available,closes_at FROM event_meals WHERE day='2027-06-11' AND kind='lunch'").get()).toMatchObject({available:1,closes_at:'2027-05-31T22:00:15.000Z'});
    await dialog.getByText('Porce pro kuchyň',{exact:true}).click();
    await expect(dialog.locator('.meal-portions')).toContainText('2×');
    await dialog.locator('.meal-portions summary').click();
    await expect(dialog.getByRole('link')).toHaveAttribute('href','admin.html?section=reservations&event=united-2027&reservation=approved-one');
    await dialog.getByText('Nabídka',{exact:true}).click();
    await expect(forms.nth(2).getByRole('spinbutton')).toHaveValue('151');
    await forms.nth(3).getByRole('spinbutton').fill('199');
    await forms.nth(3).getByRole('button').click();
    await expect(forms.nth(3)).toContainText('objednané porce');
    page.once('dialog',d=>d.dismiss());await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    page.once('dialog',d=>d.accept());await dialog.locator('.meal-dismiss').click();await expect(dialog).toBeHidden();
    await open.click();await page.keyboard.press('Escape');await expect(dialog).toBeHidden();
    await open.click();await dialog.getByRole('button',{name:'Zavřít',exact:true}).click();await expect(dialog).toBeHidden();
    expect(c.observations.pageErrors).toEqual([]);
  }finally{c.r.db.close()}
});

test('Kitchen can be retried on its own without losing work. Losing access closes the editor.',async({page})=>{
  const c=await setup(page);
  try{
    let fail=true;
    await page.route('https://api.e36united.cz/api/admin/events/united-2027/kitchen',route=>{
      if(!fail||route.request().method()==='OPTIONS')return route.fallback();
      fail=false;
      return route.fulfill({status:500,headers:{'Access-Control-Allow-Origin':'*'},json:{message:'Chyba načtení porcí'}});
    });
    await page.goto('/admin.html?section=accommodation&event='+event);
    await page.locator('.admin-section-nav [data-meal-link]').click();
    const dialog=page.getByRole('dialog',{name:'Nabídka stravování'});
    const price=dialog.getByRole('spinbutton').first();
    await price.fill('176');
    await dialog.getByText('Porce pro kuchyň',{exact:true}).click();
    await expect(dialog).toContainText('Chyba načtení porcí');
    await dialog.getByRole('button',{name:'Načíst znovu'}).click();
    await expect(dialog.locator('.meal-portions')).toContainText('2×');
    await dialog.getByText('Nabídka',{exact:true}).click();
    await expect(price).toHaveValue('176');
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('admin:accesslost')));
    await expect(dialog).toBeHidden();
    await expect(page.locator('dialog.meal-settings')).toHaveCount(0);
    expect(c.observations.pageErrors).toEqual([]);
  }finally{c.r.db.close()}
});
