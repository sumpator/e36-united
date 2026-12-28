import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from './fixtures.mjs';

for(const [width,height] of [[360,420],[390,844],[1440,900]])test(`garage completion remains reachable ${width} ${height}`,async({page},info)=>{
 const observations=await prepareE2ePage(page,{authenticated:true});
 await page.setViewportSize({width,height});await page.goto('/member.html?section=garage');
 await page.locator('[data-open-car]').click();const modal=page.locator('[data-car-modal]'),submit=modal.locator('[data-car-submit]');
 await expect(modal).toBeVisible();await expect(submit).toBeInViewport();await expect(modal.locator('[name=body]')).toHaveValue('Sedan');
 await expect(modal.locator('[name=nickname]')).toHaveValue('');await expect(modal.locator('[name=nickname]')).toHaveAttribute('placeholder','Moje E36');
 await submit.click();await expect(modal).toBeVisible();expect(observations.carWrites).toEqual([]);
 await modal.locator('[name=nickname]').fill('Vlastní název');await modal.locator('[name=model]').fill('328i');
 await expect(submit).toBeInViewport();await page.screenshot({path:info.outputPath('garage-completion.png')});
 if(width===390){
  await page.evaluate(()=>{const viewport=window.visualViewport;Object.defineProperties(viewport,{height:{configurable:true,value:420},offsetTop:{configurable:true,value:50}});viewport.dispatchEvent(new Event('resize'))});
  const box=await submit.boundingBox();expect(box.y).toBeGreaterThanOrEqual(50);expect(box.y+box.height).toBeLessThanOrEqual(470);
  await page.screenshot({path:info.outputPath('garage-keyboard-viewport.png')});
 }
 await modal.getByRole('button',{name:'Zrušit',exact:true}).click();await expect(modal).toBeHidden();
 await page.locator('[data-open-car]').click();await expect(modal.locator('[name=nickname]')).toHaveValue('');
 await modal.getByRole('button',{name:'Zrušit',exact:true}).click();
 await page.locator('[data-edit-car="car-001"]').click();await expect(submit).toContainText('Uložit změny');await expect(submit).toBeInViewport();await expect(modal.locator('[name=nickname]')).toHaveValue('Estoril');
 expect(observations.carWrites).toEqual([]);expectNoUnexpectedClientErrors(observations);
});

test('history explains each missing condition before enabling its existing confirmation',async({page})=>{
 const observations=await prepareE2ePage(page,{authenticated:true,clubPayload:{history:[{eventId:'united-2024',eventYear:2024,concluded:true,attendance:{status:'not_claimed'},showShine:{competed:false,status:'not_claimed'},evidence:[]}]}});
 await page.goto('/member.html?section=club');await page.locator('[data-club-tab=history]').click();await page.locator('[data-open-history-editor]').click();
 const form=page.locator('[data-history-claim-form]'),submit=form.locator('[data-history-submit]'),hint=form.locator('[data-history-submit-hint]');
 await expect(submit).toBeDisabled();
 const action=form.locator('.history-review-action');
 await action.focus();await expect(action.getByRole('tooltip')).toHaveText('Neprovedl jsi žádné změny.');
 await expect(action.getByRole('tooltip')).toBeVisible();
 await form.locator('[data-history-sns-choice=yes]').click();await expect(submit).toBeDisabled();
 await form.locator('[data-history-sns-choice=no]').click();await expect(form).toHaveAttribute('data-dirty','false');
 await expect(submit).toBeDisabled();
 // The submit handler must still protect against an implicit submit, not just clicks.
 await form.evaluate(el=>el.requestSubmit());await expect(form.locator('[data-history-evidence-error]')).toHaveText('Přidej alespoň jednu fotografii účasti.');await expect(form.locator('[data-history-evidence-field]')).toBeFocused();
 await form.locator('[data-history-sns-choice=yes]').click();await form.locator('[data-history-evidence-input]').setInputFiles({name:'evidence.webp',mimeType:'image/webp',buffer:readFileSync('assets/images/showshine/ss_z3.webp')});
 await expect(submit).toBeDisabled();await expect(hint).toHaveText('Ještě vyber soutěžní kategorii.');await form.evaluate(el=>el.requestSubmit());await expect(page.locator('[data-toast]')).toHaveText('Vyber Show & Shine kategorii.');
 await form.locator('[data-history-category-trigger]').click();await form.locator('[data-history-category-value=coupe]').click();
 await expect(submit).toBeEnabled();await expect(hint).toContainText('Připraveno k odeslání');await expect(submit).toHaveAttribute('aria-describedby',await hint.getAttribute('id'));
 page.once('dialog',dialog=>{expect(dialog.message()).toBe('Zahodit neodeslané změny tohoto ročníku?');return dialog.accept()});await page.getByRole('button',{name:'Zavřít editor historie',exact:true}).click();await expect(page.locator('[data-history-editor]')).toBeHidden();expectNoUnexpectedClientErrors(observations);
});

test('private attendance stays local to the year and does not become a claim',async({page})=>{
 const history=['first','second'].map((eventId,i)=>({eventId,eventYear:2026-i,concluded:true,attendance:{status:'not_claimed'},showShine:{status:'not_claimed'},evidence:[]}));
 history.push({eventId:'verified',eventYear:2024,concluded:true,attendance:{status:'approved'},showShine:{status:'rejected',competed:true,category:'coupe',placement:2},evidence:[]});
 const observations=await prepareE2ePage(page,{authenticated:true,clubPayload:{privateAttendanceEnabled:true,history}});
 const notes=[],claims=[];
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'POST,OPTIONS'};
 await page.route('**/api/history/note',route=>{
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
   const body=route.request().postDataJSON();notes.push(body);
   return route.fulfill({headers,json:{ok:true,marked:body.marked}});
 });
 await page.route('**/api/history/claims',route=>{claims.push(route.request().method());return route.abort()});
 await page.goto('/member.html?section=club');
 const year=page.locator('[data-open-history-year=first]'),modal=page.locator('[data-history-editor]'),submit=modal.locator('[data-history-submit]');
 await year.click();await modal.locator('[data-attendance-note]').click();
 await expect(modal.locator('[data-attendance-note]')).toHaveText('Odebrat záznam');
 await expect(year).toHaveClass(/is-personal/);
 await expect(submit).toBeDisabled();
 await modal.locator('[data-history-year-select=second]').click();
 await expect(modal.locator('[data-attendance-note]')).toHaveText('Uložit účast bez fotky');
 await modal.locator('[data-history-year-select=first]').click();
 await expect(modal.locator('[data-attendance-note]')).toHaveText('Odebrat záznam');
 await modal.locator('[data-history-year-select=verified]').click();await expect(modal.locator('[data-attendance-note]')).toHaveCount(0);
 await modal.locator('[data-history-edit-selected]').click();
 await expect(submit).toBeDisabled();
 await modal.locator('[data-history-claim-form]').evaluate(el=>el.requestSubmit());
 await modal.locator('.history-placement-options label.is-gold').click();await expect(submit).toBeEnabled();
 await modal.locator('.history-placement-options label.is-silver').click();await expect(submit).toBeDisabled();
 await modal.getByRole('button',{name:'Zavřít editor historie'}).click();await expect(modal).toBeHidden();
 await expect(year).toBeFocused();
 expect(notes).toEqual([{eventId:'first',marked:true}]);expect(claims).toEqual([]);
 expectNoUnexpectedClientErrors(observations);
});
