// Real UI open/Escape/reopen/cancel; local built assets, synthetic demo only. Never confirms a destructive operation.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const dist=fileURLToPath(new URL('../dist',import.meta.url));
const output=process.env.SOLIS_DIALOG_OUTPUT;
const url='http://127.0.0.1:48727'; (async()=>{
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const result=[];
for(const [width,height,reduce] of [[1440,900,false],[390,844,true]]){
const page=await browser.newPage({viewport:{width,height},reducedMotion:reduce?'reduce':'no-preference',serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==url)return r.abort(); const pathname=u.pathname==='/'?'/index.html':u.pathname; const f=dist+pathname; if(!fs.existsSync(f))return r.fulfill({status:404,body:''});const mime={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'}[pathname.split('.').pop()]||'application/octet-stream';await r.fulfill({body:fs.readFileSync(f),contentType:mime});});await page.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));localStorage.setItem('local_transactions','[]');window.events=[];window.wa=[];const id=e=>!e?'':e.getAttribute('data-tab-panel')||e.getAttribute('data-testid')||e.id||e.classList?.value.slice(0,100);for(const tp of ['animationstart','transitionrun'])document.addEventListener(tp,e=>window.events.push([Math.round(performance.now()),e.type,e.animationName||e.propertyName,id(e.target)]),true);const an=Element.prototype.animate;Element.prototype.animate=function(k,o){let a=an.call(this,k,o);if(o&&typeof o==='object')window.wa.push([Math.round(performance.now()),id(this),o.duration,o.easing,Array.isArray(k)?k.slice(-1)[0]:Object.keys(k||{}).slice(0,9)]);return a;};});
await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForTimeout(500);  await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:5000});await page.locator('[data-solis-lens-target=operations]').waitFor();await page.waitForTimeout(900);

let ledger=await page.evaluate(()=>localStorage.getItem('local_transactions'));const cases=[];
async function exercise(kind,open,dlg){
 await open.click();await dlg.waitFor({state:'visible',timeout:6000});await page.waitForTimeout(430);
 let focused=await dlg.evaluate(n=>n.contains(document.activeElement));
 assert.ok(focused,'focus in '+kind);const before=await dlg.evaluate(n=>({w:n.offsetWidth,h:n.offsetHeight,buttons:n.querySelectorAll('button').length}));
 await page.keyboard.press('Escape');
 const exit=await page.evaluate(k=>{const el=document.querySelector('[data-solis-modal-surface='+k+']'),owner=el?.closest('[data-solis-overlay-present]');return !el?'gone':{roles:el.getAttribute('role'),content:el.textContent.trim(),buttons:el.querySelectorAll('button').length,inert:owner?.hasAttribute('inert'),pointer:owner&&getComputedStyle(owner).pointerEvents,height:el.offsetHeight};},kind);
 if(!reduce){assert.ok(exit!=='gone','presentational close must survive logical close');assert.deepEqual([exit.roles,exit.content,exit.buttons,exit.inert,exit.pointer],[null,'',0,true,'none']);assert.ok(exit.height>0);}
 await open.click();await dlg.waitFor({state:'visible'});await page.waitForTimeout(540);assert.equal(await dlg.count(),1);
 await page.evaluate(k=>{globalThis.__dialogFrames=[];const panel=document.querySelector('[data-solis-modal-surface='+k+']'),owner=panel.closest('[data-solis-overlay-present]'),scrim=panel.previousElementSibling;const observer=new MutationObserver(()=>{if(owner.getAttribute('data-solis-overlay-present')!=='false')return;observer.disconnect();const t=performance.now();const collect=()=>{if(!panel.isConnected)return;const s=getComputedStyle(panel);globalThis.__dialogFrames.push([Math.round(performance.now()-t),+s.opacity,s.transform,+getComputedStyle(scrim).opacity]);requestAnimationFrame(collect);};collect();});observer.observe(owner,{attributes:true,attributeFilter:['data-solis-overlay-present']});},kind);
 if(kind==='confirmation'){await dlg.getByRole('button',{name:'Отмена',exact:true}).click();}else{await dlg.locator('[aria-label="Закрыть детали дня"]').click();}
 await page.locator('[data-solis-modal-surface='+kind+']').waitFor({state:'detached',timeout:3000});assert.ok(await open.evaluate(n=>n===document.activeElement),'restored focus after '+kind);
 let animations=await page.evaluate(()=>window.wa.filter(x=>[220,260,360].includes(x[2])).map(x=>[x[1],x[2]]).slice(-20));
 assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),ledger);cases.push({kind,before,exit,animations,frames:await page.evaluate(()=>globalThis.__dialogFrames),focusRestored:true,ledgerUnchanged:true});
}
await page.locator('.solis-header .solis-ai-prompt').click();const clear=page.getByRole('button',{name:'Очистить диалог'});await clear.waitFor({timeout:8000});await exercise('confirmation',clear,page.getByRole('alertdialog'));await page.keyboard.press('Escape');
await page.locator('[data-solis-hub-button=finance]').click();await page.locator('[data-solis-section-button=dashboard]').click();
const panel=page.locator('[data-tab-panel=budget].flex');const day=panel.locator('[data-budget-date-button][data-budget-date-count]:not([data-budget-date-count="0"])').filter({visible:true}).first();await day.waitFor({timeout:7000});await day.click();
const dayOpen=panel.getByRole('button',{name:width===390?'Операции за выбранный день':'Операции за день',exact:true}).filter({visible:true}).first();await dayOpen.waitFor({timeout:7000});await exercise('day',dayOpen,page.getByTestId('terra-day-detail'));
result.push({width,reduce,cases,errors});if(output)fs.writeFileSync(output,JSON.stringify(result,null,2));await page.close();
}
await browser.close();console.log(result.map(({width,reduce,cases})=>({width,reduce,passed:cases.length})));
})().catch(e=>{console.error(e);process.exit(1);})
