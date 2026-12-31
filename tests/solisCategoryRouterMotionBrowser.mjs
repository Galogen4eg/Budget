// Real UI open/Escape/reopen/cancel; local built assets, synthetic demo only. Never confirms a destructive operation.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const dist=fileURLToPath(new URL('../dist',import.meta.url));
const output=process.env.SOLIS_CATEGORY_ROUTER_OUTPUT;
const url='http://127.0.0.1:48739'; (async()=>{
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const result=[];
for(const [width,height,reduce] of [[1440,900,false],[390,844,true]]){
const page=await browser.newPage({viewport:{width,height},reducedMotion:reduce?'reduce':'no-preference',serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==url)return r.abort(); const pathname=u.pathname==='/'?'/index.html':u.pathname; const f=dist+pathname; if(!fs.existsSync(f))return r.fulfill({status:404,body:''});const mime={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'}[pathname.split('.').pop()]||'application/octet-stream';await r.fulfill({body:fs.readFileSync(f),contentType:mime});});await page.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));localStorage.setItem('local_transactions','[]');window.events=[];window.wa=[];const id=e=>!e?'':e.getAttribute('data-solis-modal-surface')||((e.getAttribute('aria-hidden')==='true'&&e.nextElementSibling?.getAttribute('data-solis-modal-surface'))?(e.nextElementSibling.getAttribute('data-solis-modal-surface')+':scrim'):'')||e.getAttribute('data-tab-panel')||e.getAttribute('data-testid')||e.id||e.classList?.value.slice(0,100);for(const tp of ['animationstart','transitionrun'])document.addEventListener(tp,e=>window.events.push([Math.round(performance.now()),e.type,e.animationName||e.propertyName,id(e.target)]),true);const an=Element.prototype.animate;Element.prototype.animate=function(k,o){let a=an.call(this,k,o);if(o&&typeof o==='object')window.wa.push([Math.round(performance.now()),id(this),o.duration,o.easing,Array.isArray(k)?k.slice(-1)[0]:Object.keys(k||{}).slice(0,9)]);return a;};});
await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForTimeout(500);  await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:5000});await page.locator('[data-solis-lens-target=operations]').waitFor();await page.waitForTimeout(900);

const cases=[];let ledger=await page.evaluate(()=>localStorage.getItem('local_transactions'));const lockBefore=await page.evaluate(()=>document.body.style.overflow);
const owner=page.locator('[data-solis-picker-present]'),active=owner.filter({has:page.locator('[data-terra-picker-panel]')});
const shown=l=>l.filter({visible:true}).first();
async function exercise(source,opener,select){
 await opener.click();await active.waitFor({state:'visible',timeout:6500});await page.waitForTimeout(500);
 assert.equal(await active.count(),1);assert.ok(await active.evaluate(n=>n.contains(document.activeElement)));assert.equal(await page.evaluate(()=>document.body.style.overflow),'hidden');
 const start=await owner.evaluate(n=>{window.__pickerExit=null;return n.getAttribute('data-solis-picker-present');});assert.equal(start,'true');
 await owner.evaluate(n=>{const ob=new MutationObserver(()=>{if(n.getAttribute('data-solis-picker-present')!=='false')return;ob.disconnect();window.__pickerExit={role:n.getAttribute('role'),content:n.textContent.trim(),buttons:n.querySelectorAll('button,input,select,textarea').length,pointer:getComputedStyle(n).pointerEvents,panelHeight:n.firstElementChild.offsetHeight};});ob.observe(n,{attributes:true,attributeFilter:['data-solis-picker-present']});});
 if(select){const cat=active.locator('button[aria-expanded]').filter({visible:true}).first();if(await cat.getAttribute('aria-expanded')==='false')await cat.click();await active.getByRole('button',{name:/Все расходы \(/}).filter({visible:true}).first().click();await active.getByRole('button',{name:'Подтвердить выбор'}).click();}else await page.keyboard.press('Escape');
 await active.waitFor({state:'detached',timeout:3000});const exit=await page.evaluate(()=>window.__pickerExit);
 if(!reduce){assert.ok(exit,source+' expected real closing shell');assert.deepEqual([exit.role,exit.content,exit.buttons,exit.pointer],[null,'',0,'none']);assert.ok(exit.panelHeight>0);}
 await owner.waitFor({state:'detached',timeout:3500});
 if(!select){assert.equal(await page.evaluate(()=>document.body.style.overflow),lockBefore);assert.ok(await opener.evaluate(n=>document.activeElement===n));}
 else{const drill=page.locator('[role="dialog"]').filter({visible:true}).first();await drill.waitFor({timeout:5000});assert.notEqual(await drill.getAttribute('aria-label'),'Выбор категории');assert.ok(await drill.evaluate(n=>n.contains(document.activeElement)));await page.keyboard.press('Escape');await drill.waitFor({state:'detached',timeout:4000});}
 assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),ledger);
 cases.push({source,selected:select,exit,ledgerUnchanged:true});
}
const overview=shown(page.getByRole('button',{name:'Управление категориями',exact:true}));
await overview.waitFor({timeout:8000});await exercise('overview',overview,false);await exercise('overview',overview,true);
await page.locator('[data-solis-hub-button=finance]').click();await page.locator('[data-solis-section-button=dashboard]').click();
const budget=shown(page.locator('[data-tab-panel=budget].flex').getByRole('button',{name:'Категории',exact:true}));
await budget.waitFor({timeout:8000});await exercise('budget',budget,false);await exercise('budget',budget,true);
assert.equal(errors.length,0,JSON.stringify(errors));
result.push({width,reduce,cases,errors});if(output)fs.writeFileSync(output,JSON.stringify(result,null,2));await page.close();
}
await browser.close();console.log(result.map(({width,reduce,cases})=>({width,reduce,passed:cases.length})));
})().catch(e=>{console.error(e);process.exit(1);})
