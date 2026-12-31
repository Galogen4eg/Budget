// Native keyboard regression for previously observed stale modal exit removal.
// Only immutable loopback builds and synthetic demo; no backend writes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
const url=process.env.BUDGET_SMOKE_URL||'http://127.0.0.1:4173';
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname));
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
const results=[];
try{
 for(const [width,mode] of [[1440,'normal'],[390,'normal'],[1440,'os-reduced'],[390,'os-reduced'],[1440,'app-off']].filter(v=>!process.env.BUDGET_EDITOR_PROFILE||v.join('-')===process.env.BUDGET_EDITOR_PROFILE)){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,reducedMotion:mode==='os-reduced'?'reduce':'no-preference',serviceWorkers:'block'});
  const errors=[];const result={width,mode,status:'FAIL',errors};results.push(result);
  page.on('pageerror',err=>errors.push(String(err)));
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
  await page.addInitScript(({mode})=>{
   localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1000,privacyMode:false,startTab:'shopping'}));
   localStorage.setItem('local_shopping',JSON.stringify([{id:'editor-race-fixture',title:'QA молоко',amount:'2',unit:'л',category:'dairy',memberId:'m1',priority:'medium',completed:false}]));
   if(mode==='app-off')localStorage.setItem('budget:warm-feedback:demo',JSON.stringify({soundEnabled:false,volume:.5,hapticsEnabled:false,reduceMotion:true}));
   const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};
  },{mode});
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Локальный демо-режим/}).click();
   await page.locator('[data-solis-hub-button=home]').waitFor();
   if(!await page.locator('[data-solis-home-view=shopping]').isVisible())await page.locator('[data-solis-hub-button=home]').click();
   const opener=page.getByRole('button',{name:/^Редактировать товар:/}).filter({visible:true}).first();
   await opener.waitFor({timeout:8000});
   if(mode==='app-off')await page.waitForFunction(()=>document.documentElement.dataset.warmReducedMotion==='true');
   const label=await opener.getAttribute('aria-label');
   const localBefore=await page.evaluate(()=>localStorage.getItem('local_shopping'));assert.ok(JSON.parse(localBefore).length>0);
   const dialog=page.getByTestId('terra-shopping-editor');const portal=page.locator('[data-solis-shopping-editor-overlay]');
   for(let cycle=0;cycle<3;cycle++){
    await opener.focus();await page.keyboard.press('Enter');await dialog.waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('[data-solis-shopping-name]'));
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('[data-testid=terra-shopping-editor]')).opacity)>.999);
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),label,'real keyboard opener not restored');
    // Reopen immediately after role loss, NOT after an arbitrary exit delay.
    await page.keyboard.press('Enter');await dialog.waitFor({state:'visible'});
    await page.waitForTimeout(cycle===2?2150:180); // final observation exceeds old shell watchdog
    assert.equal(await dialog.count(),1,'older exit removed latest logical open');
    assert.equal(await portal.count(),1);
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await portal.waitFor({state:'detached',timeout:4500});
    assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')),label);
   }
   // Subsequent real control must be interactive, not occluded by an unexpected remount.
   const search=page.getByLabel('Поиск по товарам в семейном списке');
   await search.fill('QA search');assert.equal(await search.inputValue(),'QA search');
   await search.fill('');assert.equal(await portal.count(),0);
   assert.equal(await page.evaluate(()=>localStorage.getItem('local_shopping')),localBefore);
   assert.deepEqual(errors,[]);result.status='PASS';result.latest=true;result.detached=true;
  }catch(e){result.error=String(e);console.error(width,mode,e);}
  finally{await page.close();}
 }
}finally{await browser.close();if(process.env.BUDGET_SOLIS_OUTPUT)await fs.writeFile(process.env.BUDGET_SOLIS_OUTPUT,JSON.stringify(results,null,2));}
assert.ok(results.length>0&&results.every(r=>r.status==='PASS'),JSON.stringify(results));
console.log(JSON.stringify(results));
