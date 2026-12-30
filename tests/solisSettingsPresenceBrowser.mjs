// The Settings shell must actually detach, not merely become roleless/hidden.
// Read-only synthetic demo on immutable loopback builds; no production writes.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import fs from 'node:fs/promises';
const url=process.env.BUDGET_SMOKE_URL||'http://127.0.0.1:4173';
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname));
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']});
const results=[];
const profiles=[[1440,'normal'],[390,'normal'],[1440,'os-reduced'],[390,'os-reduced'],[390,'app-reduced']];
try {
 for(const [width,mode] of profiles.filter(p=>!process.env.BUDGET_SETTINGS_PROFILE||p.join('-')===process.env.BUDGET_SETTINGS_PROFILE)){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900},deviceScaleFactor:1,hasTouch:width===390,reducedMotion:mode==='os-reduced'?'reduce':'no-preference',serviceWorkers:'block'});
  const errors=[];page.on('pageerror',err=>errors.push(String(err)));
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort());
  await page.addInitScript(({mode})=>{
   localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1234.56,privacyMode:false,startTab:'overview'}));
   localStorage.setItem('local_transactions',JSON.stringify([{id:'presence-fixture',amount:12.34,type:'expense',category:'food',memberId:'m1',note:'Presence QA fixture',date:new Date().toISOString()}]));
   if(mode==='app-reduced')localStorage.setItem('budget:warm-feedback:demo',JSON.stringify({soundEnabled:false,volume:.25,hapticsEnabled:false,reduceMotion:true}));
   const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};
  },{mode});
  const result={width,mode,status:'FAIL',cycles:[],errors};results.push(result);
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:/Локальный демо-режим/}).click();
   const trigger=page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/}).filter({visible:true}).first();
   const dialog=page.getByRole('dialog',{name:'Настройки',exact:true});
   const portal=page.locator('.warm-settings-overlay[data-solis-portal]');
   await trigger.waitFor({state:'visible'});
   // The demo may hydrate its documented fallback rows rather than a caller's
   // preferred seed. Wait for actual ledger rows to establish the authority.
   await page.locator('[data-solis-hub-button=operations]').click();
   const ledgerRows=page.locator('[data-history-row]').filter({visible:true});
   await ledgerRows.first().waitFor({state:'visible',timeout:8000});
   const ledgerBefore=JSON.parse(await page.evaluate(()=>localStorage.getItem('local_transactions')));
   const displayedIds=await ledgerRows.evaluateAll(rows=>rows.map(row=>row.dataset.historyRow));
   assert.ok(Array.isArray(ledgerBefore)&&ledgerBefore.length>0&&displayedIds.length>0);
   assert.ok(displayedIds.every(id=>ledgerBefore.some(tx=>tx.id===id)),'local ledger and actual visible rows disagree');
   if(mode==='app-reduced')await page.waitForFunction(()=>document.documentElement.dataset.warmReducedMotion==='true');
   // Record actual DOM lifetime and sensitive payload before it can become merely invisible.
   await page.evaluate(()=>{
    const row=()=>{const p=document.querySelector('.warm-settings-overlay[data-solis-portal]'),s=p?.querySelector('[data-warm-settings=true]');return{t:performance.now(),count:document.querySelectorAll('.warm-settings-overlay[data-solis-portal]').length,present:p?.getAttribute('data-solis-overlay-present')??null,role:s?.getAttribute('role')??null,active:document.activeElement?.getAttribute('aria-label')??null,pointer:p?getComputedStyle(p).pointerEvents:null,opacity:s?Number(getComputedStyle(s).opacity):null,text:s?.textContent?.trim().length??0,controls:s?.querySelectorAll('button,input,textarea,select').length??0};};
    window.__solisPresenceSamples=[];window.__solisPresenceMark=phase=>{window.__solisPresenceSamples.push({...row(),phase});};
    let frame;const record=()=>{window.__solisPresenceSamples.push(row());frame=requestAnimationFrame(record);};frame=requestAnimationFrame(record);
    const observer=new MutationObserver(()=>{window.__solisPresenceSamples.push({...row(),mutation:true});});
    observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-solis-overlay-present','role']});
    window.__solisPresenceStop=()=>{cancelAnimationFrame(frame);observer.disconnect();};
   });
   const open=async()=>{await trigger.click();await dialog.waitFor({state:'visible'});await page.waitForFunction(()=>{const s=document.querySelector('[data-terra-settings=true]');return s&&Number(getComputedStyle(s).opacity)>.999;});assert.equal(await portal.count(),1);};
   const close=async()=>{await dialog.getByRole('button',{name:'Закрыть настройки'}).filter({visible:true}).first().focus();await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});};
   const detach=async()=>{await portal.waitFor({state:'detached',timeout:4500});assert.equal(await page.locator('.warm-settings-overlay').count(),0);await page.waitForFunction(()=>document.activeElement instanceof HTMLElement&&!document.activeElement.closest('[inert]')&&/^(Настройки|Настройки и профиль)$/.test(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent?.trim()||''));};
   await open();await page.evaluate(()=>window.__solisPresenceMark('first-close'));await close();await detach();
   result.cycles.push('ordinary-detach');
   await open();await page.evaluate(()=>window.__solisPresenceMark('interrupt-close'));await close();
   // Reopen while a normal exit is still present where the real renderer permits.
   const wasExiting=await portal.count()===1;
   await open();await page.evaluate(()=>window.__solisPresenceMark('second-close'));await close();await detach();
   result.cycles.push(wasExiting?'interrupted-detach':'reopen-detach');
   await open();await dialog.getByRole('button',{name:'Закрыть настройки'}).filter({visible:true}).first().click();await detach();
   result.cycles.push('close-button-detach');
   const samples=await page.evaluate(()=>{window.__solisPresenceStop();return window.__solisPresenceSamples;});
   assert.ok(samples.every(x=>x.count<=1));
   assert.ok(samples.filter(x=>x.present==='false').every(x=>x.role===null&&x.pointer==='none'&&x.text===0&&x.controls===0),'exiting content still interactive or visible');
   const exits=[];
   for(let i=0;i<samples.length;i++){const first=samples[i];if(first.present!=='false'||(i>0&&samples[i-1].present==='false'))continue;
    const final=samples.slice(i+1).find(x=>x.present!=='false');if(final)exits.push({elapsed:final.t-first.t,detached:final.count===0,firstOpacity:first.opacity});
   }
   assert.ok(exits.filter(x=>x.detached).length>=3,'missing real detach measurements');
   assert.ok(exits.filter(x=>x.detached).every(x=>x.elapsed<1800),'exit exceeded native completion, near safety deadline');
   if(mode==='normal')assert.ok(samples.some(x=>x.present==='false'&&x.opacity>0),'normal exit was never observed');
   result.exits=exits;
   assert.deepEqual(JSON.parse(await page.evaluate(()=>localStorage.getItem('local_transactions'))),ledgerBefore);
   assert.deepEqual(errors,[]);
   result.samples=samples;result.status='PASS';
  }catch(e){result.error=String(e);result.samples=await page.evaluate(()=>window.__solisPresenceSamples??[]).catch(()=>[]);console.error(width,mode,e);}
  finally{await page.close();}
 }
}finally{await browser.close();if(process.env.BUDGET_SOLIS_OUTPUT)await fs.writeFile(process.env.BUDGET_SOLIS_OUTPUT,JSON.stringify(results,null,2));}
assert.ok(results.length>0&&results.every(r=>r.status==='PASS'),JSON.stringify(results.map(({samples,...r})=>r)));
console.log(JSON.stringify(results.map(({samples,...r})=>({...r,samples:samples.length}))));
