import {test,expect} from '@playwright/test';
import {prepareE2ePage,expectNoUnexpectedClientErrors} from './fixtures.mjs';
import {memberRuntime} from '../helpers/admin-member-runtime.mjs';
import {saveAttendanceNote,getUnitedClub} from '../../worker/domains/club/index.js';

// Generated 96 × 64 red/blue HEIC fixture, no personal metadata.
const heic=Buffer.from('AAAAHGZ0eXBoZWljAAAAAG1pZjFoZWljbWlhZgAAAVZtZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAACJpbG9jAAAAAERAAAEAAQAAAAABegABAAAAAAAAAKMAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAA5waXRtAAAAAAABAAAA1mlwcnAAAAC3aXBjbwAAAHhodmNDAQNwAAAAkAAAAAAAHvAA/P34+AAADwNgAAEAGEABDAH//wNwAAADAJAAAAMAAAMAHroCQGEAAQArQgEBA3AAAAMAkAAAAwAAAwAeoDCBBZbqSSmubgIaDAgAAAMAyAAAAwAIQGIAAQAHRAHBcrAiQAAAABNjb2xybmNseAABAA0ABoAAAAAUaXNwZQAAAAAAAABgAAAAQAAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEgQIDBAAAAKttZGF0AAAAnygBrwZ48Vfdnzf8Rx///6dn+Q/m/3Xh5XBf/Jevvv69SP/+XRdm+YvW9GSxSdFWf1MN0mY1VrXbNZfrboCM7nkVsDrEI4nMx5a8uuFXheabsVuQOX8GcLjnXMCyYeEPxp8yIQGMr7/+OOn/4H784Zz/wf4QC3W8Pzh/ISu3OXOd5+9M4MFodvHxmC7+qlORZrycsz+yvfzWt+iH1fRdwA==','base64');
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization,Content-Type','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
test('HEIC and HEIF convert locally with real pixels and invalid metadata is rejected before upload',async({page})=>{
 const obs=await prepareE2ePage(page);
 await page.goto('/member.html');
 const results=await page.evaluate(async data=>{
   const {preparePhoto,photoForUpload}=await import('/photo-input.js?v=20261221-united1');
   const bytes=new Uint8Array(data);
   const converted=await preparePhoto(new File([bytes],'camera.HEIC',{type:'image/heic'}));
   const jpg=await photoForUpload(converted),bitmap=await createImageBitmap(jpg);
   const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
   const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();
   const pixel=x=>Array.from(ctx.getImageData(x,30,1,1).data);
   const invalid=bytes.slice();new DataView(invalid.buffer).setUint32(323,18000);
   const reject=async input=>{try{await preparePhoto(input);return ''}catch(error){return error.message}};
   return {type:jpg.type,name:converted.name,width:canvas.width,height:canvas.height,left:pixel(20),right:pixel(70),
    unsafe:await reject(new File([invalid],'large.heif')),bad:await reject(new File(['xxx'],'bad.heic'))};
 },Array.from(heic));
 expect(results).toMatchObject({type:'image/jpeg',name:'camera.jpg',width:96,height:64});
 expect(results.left[0]).toBeGreaterThan(180);expect(results.right[2]).toBeGreaterThan(170);
 expect(results.unsafe).toContain('megapixelů');expect(results.bad).toContain('HEIC');
 expectNoUnexpectedClientErrors(obs);
});

test('member can keep a private year without a photo and later prepare HEIC evidence',async({page})=>{
 const {db,env}=memberRuntime(),auth={uid:'n'};
 try{
  db.exec("UPDATE events SET event_end_at='2025-06-30' WHERE id='old'");
  const obs=await prepareE2ePage(page,{authenticated:true,member:{id:'n'},cars:[]});
  for(const path of ['united-club','history/note'])await page.route('**/api/'+path,async route=>{
   const q=route.request();if(q.method()==='OPTIONS')return route.fulfill({status:204,headers});
   const result=path==='united-club'?await getUnitedClub(env,auth,''):await saveAttendanceNote(new Request(q.url(),{method:'POST',body:q.postData()}),env,auth,'');
   await route.fulfill({status:result.status,headers,json:await result.json()});
  });
  await page.setViewportSize({width:375,height:790});await page.goto('/member.html?section=club');
  const dialog=page.locator('[data-onboarding-intro-modal]');await expect(dialog).toBeVisible();await dialog.getByRole('button',{name:'Zavřít úvod'}).click();await expect(dialog).toBeHidden();
  const year=page.locator('[data-open-history-year=old]'),note=page.locator('[data-attendance-note]');
  const submit=page.locator('[data-history-submit]'),logo=year.locator('.history-personal-logo');
  await year.click();await expect(note).toHaveText('Uložit účast bez fotky');await expect(submit).toBeDisabled();
  await note.click();await expect(note).toHaveText('Odebrat záznam');
  await expect(submit).toBeDisabled();await expect(year).toHaveClass(/is-personal/);
  await expect(page.locator('[data-history-year-select=old]')).toHaveClass(/is-personal/);
  await expect(logo).toHaveCount(1);await expect.poll(()=>logo.evaluate(el=>el.naturalWidth)).toBeGreaterThan(0);
  await expect(year.locator('[data-history-card-evidence-id]')).toHaveCount(0);
  await page.reload();await expect(year).toContainText('NEOVĚŘENO');await expect(logo).toBeVisible();await year.click();
  await note.click();await expect(note).toHaveText('Uložit účast bez fotky');
  await expect(year).toContainText('NEUVEDENO');await expect(logo).toHaveCount(0);
  await expect(submit).toBeDisabled();
  await page.locator('[data-history-evidence-input]').setInputFiles({name:'mobile.HEIC',mimeType:'image/heic',buffer:heic});
  await expect(page.locator('[data-history-evidence-preview] img')).toBeVisible();
  expect(await page.locator('[data-history-evidence-preview] img').evaluate(img=>img.naturalWidth)).toBe(96);
  await expect(submit).toBeEnabled();
  await note.click();await expect(note).toHaveText('Odebrat záznam');
  await expect(page.locator('[data-history-evidence-preview] img')).toBeVisible();
  await expect(submit).toBeEnabled();
  await page.locator('[data-history-evidence-input]').setInputFiles([]);
  await expect(submit).toBeDisabled();
  expect(db.prepare("SELECT count(*) n FROM united_history_claims WHERE member_id='n'").get().n).toBe(0);
  expectNoUnexpectedClientErrors(obs);
 }finally{db.close()}
});

test('HEIC prepares one JPEG preview in the garage, member photos and public gallery',async({page})=>{
 const obs=await prepareE2ePage(page,{authenticated:true});
 const file={name:'camera.heic',mimeType:'image/heic',buffer:heic};
 await page.goto('/member.html?section=garage');
 await page.locator('[data-edit-car="car-001"]').click();
 await page.locator('[data-car-photo-input]').setInputFiles(file);
 await expect(page.locator('[data-car-photo-name]')).toHaveText('camera.jpg');
 await expect(page.locator('[data-car-modal] .image-selection-preview-item img')).toBeVisible();
 await page.goto('/member.html?section=photos');
 await page.locator('[data-member-photo-toggle]').click();
 await page.locator('[data-member-photo-input]').setInputFiles(file);
 await expect(page.locator('.photo-batch img')).toBeVisible();
 await page.goto('/galerie.html');
 await page.locator('[data-community-upload] > summary').click();
 await page.locator('[data-upload-input]').setInputFiles(file);
 await expect(page.locator('[data-upload-preview]')).toContainText('camera.jpg');
 await expect(page.locator('[data-upload-preview] img')).toBeVisible();
 expect(obs.requests.filter(x=>x.startsWith('POST /api/gallery/submissions'))).toHaveLength(0);
 expectNoUnexpectedClientErrors(obs);
});
