// Real Settings UI, synthetic offline mode; never connect to external services.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
const dist=path.resolve(process.env.SOLIS_SWITCH_DIST||'/tmp/solis-motion-20261231/switch-pilot-dist');
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const url=process.env.SOLIS_SWITCH_URL||'http://127.0.0.1:48192';
const baseline=process.env.SOLIS_SWITCH_BASELINE==='1';
assert.equal(new URL(url).hostname,'127.0.0.1');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/tmp/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const results=[];
try{
 for(const [width,mode] of [[1440,'normal'],[390,'normal'],[390,'os-reduced'],[1440,'app-reduced']].filter(v=>!process.env.SOLIS_SWITCH_PROFILE||v.join('-')===process.env.SOLIS_SWITCH_PROFILE)){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,reducedMotion:mode==='os-reduced'?'reduce':'no-preference',serviceWorkers:'block'});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==new URL(url).origin)return r.abort();const file=path.resolve(dist,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!file.startsWith(dist+'/'))return r.abort();try{return await r.fulfill({body:await fs.readFile(file),contentType:mime[path.extname(file)]||'application/octet-stream'});}catch{return r.abort();}});
  await page.addInitScript(({mode})=>{
   localStorage.setItem('theme','light');localStorage.setItem('local_settings',JSON.stringify({theme:'light',initialBalance:1234.56,privacyMode:false,startTab:'overview'}));
   if(mode==='app-reduced')localStorage.setItem('budget:warm-feedback:demo',JSON.stringify({soundEnabled:false,volume:.25,hapticsEnabled:false,reduceMotion:true}));
   const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};
  },{mode});
  const result={width,mode,status:'FAIL',errors};results.push(result);
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Локальный демо-режим/}).click();
   await page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/}).filter({visible:true}).first().click();
   const modal=page.getByRole('dialog',{name:'Настройки',exact:true});await modal.waitFor();
   await modal.locator('[data-settings-nav=appearance]').filter({visible:true}).click();
   const button=modal.getByRole('switch',{name:/Скрывать суммы/});await button.waitFor();
   await button.scrollIntoViewIfNeeded();
   if(mode!=='normal')await page.waitForFunction(()=>document.documentElement.dataset.warmReducedMotion==='true');
   const track=button.locator('.terra-settings-switch-track'),thumb=track.locator('span');
   result.computed=await track.evaluate(el=>({bg:getComputedStyle(el).transitionDuration,thumb:getComputedStyle(el.firstElementChild).transitionDuration,ease:getComputedStyle(el.firstElementChild).transitionTimingFunction}));
   const before=await page.evaluate(()=>localStorage.getItem('local_transactions'));
   const capture=async()=>{
    await button.evaluate(b=>{window.__switchTrace=[];const track=b.querySelector('.terra-settings-switch-track'),thumb=track.firstElementChild;const initial=b.getAttribute('aria-checked');let start=performance.now(),changed=null;const rec=()=>{const now=performance.now(),t=now-start,cs=getComputedStyle(thumb),matrix=new DOMMatrixReadOnly(cs.transform==='none'?'matrix(1,0,0,1,0,0)':cs.transform),checked=b.getAttribute('aria-checked');if(checked!==initial&&changed===null)changed=now;window.__switchTrace.push({t,after:changed===null?null:now-changed,x:matrix.m41,checked,background:getComputedStyle(track).backgroundColor});if(changed===null?t<3000:now-changed<750)requestAnimationFrame(rec);else window.__switchTraceDone=true;};window.__switchTraceDone=false;requestAnimationFrame(rec);});
    await button.click();await page.waitForFunction(()=>window.__switchTraceDone,{},{timeout:5000});return page.evaluate(()=>window.__switchTrace);
   };
   const initial=await button.getAttribute('aria-checked');result.on=await capture();assert.equal(await button.getAttribute('aria-checked'),initial==='true'?'false':'true');result.off=await capture();assert.equal(await button.getAttribute('aria-checked'),initial);
   assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),before);
   if(mode==='normal'){
    assert.equal(result.computed.thumb,baseline?'0.15s':'0.34s');assert.equal(result.computed.bg,baseline?'0.15s':'0.22s');assert.ok(Math.abs(result.on.at(-1).x-20)<.1);assert.ok(Math.abs(result.off.at(-1).x)<.1);
    if(!baseline){assert.equal(result.computed.ease,'cubic-bezier(0.22, 1.32, 0.36, 1)');const a=result.on,b=result.off;assert.ok(a.some(x=>x.x>20.02),`no observed spring overshoot: ${JSON.stringify(a)}`);assert.ok(b.some(x=>x.x<-.02),`no observed return overshoot: ${JSON.stringify(b)}`);assert.ok(Math.abs(a.at(-1).x-20)<.1);assert.ok(Math.abs(b.at(-1).x)<.1);}
   }else{assert.ok(parseFloat(result.computed.thumb)<=.001);assert.ok(result.on.filter(x=>x.checked==='true').every(x=>Math.abs(x.x-20)<.1));}
   assert.deepEqual(errors,[]);result.status='PASS';
  }catch(e){result.error=String(e);console.error(width,mode,e);}finally{await page.close();}
 }
}finally{await browser.close();if(process.env.SOLIS_SWITCH_OUTPUT)await fs.writeFile(process.env.SOLIS_SWITCH_OUTPUT,JSON.stringify(results,null,2));}
console.log(results.map(({on,off,...x})=>({...x,onSamples:on?.length,offSamples:off?.length,peak:on?Math.max(...on.map(x=>x.x)):null,returnMin:off?Math.min(...off.map(x=>x.x)):null})));assert.ok(results.every(x=>x.status==='PASS'));
