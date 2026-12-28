import {expect} from '@playwright/test';
import {waitForScreenshotContent} from './screenshot-readiness.mjs';

export async function captureLiveScreenshot(page,name,{fullPage=false}={}){
  if(fullPage)await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
  await waitForScreenshotContent(page,{label:name});
  // Let Playwright settle motion for this capture only. Hidden transitions can leave .finished pending.
  await page.screenshot({path:'test-results/'+name+'.png',fullPage,animations:'disabled'});
  const {width,viewport}=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));
  expect(width).toBeLessThanOrEqual(viewport+1);
}
