// Real UI open/Escape/reopen/cancel; local built assets, synthetic demo only. Never confirms a destructive operation.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const dist=process.env.SOLIS_TEST_DIST||fileURLToPath(new URL('../dist',import.meta.url));
const output=process.env.SOLIS_DATA_PERIOD_OUTPUT;
const url='http://127.0.0.1:48741'; (async()=>{
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const result=[];
for(const [width,height,reduce] of [[1440,900,false],[390,844,true]]){
const page=await browser.newPage({viewport:{width,height},reducedMotion:reduce?'reduce':'no-preference',serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==url)return r.abort(); const pathname=u.pathname==='/'?'/index.html':u.pathname; const f=dist+pathname; if(!fs.existsSync(f))return r.fulfill({status:404,body:''});const mime={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'}[pathname.split('.').pop()]||'application/octet-stream';await r.fulfill({body:fs.readFileSync(f),contentType:mime});});await page.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));localStorage.setItem('local_transactions','[]');window.events=[];window.wa=[];const id=e=>!e?'':e.getAttribute('data-solis-modal-surface')||((e.getAttribute('aria-hidden')==='true'&&e.nextElementSibling?.getAttribute('data-solis-modal-surface'))?(e.nextElementSibling.getAttribute('data-solis-modal-surface')+':scrim'):'')||e.getAttribute('data-tab-panel')||e.getAttribute('data-testid')||e.id||e.classList?.value.slice(0,100);for(const tp of ['animationstart','transitionrun'])document.addEventListener(tp,e=>window.events.push([Math.round(performance.now()),e.type,e.animationName||e.propertyName,id(e.target)]),true);const an=Element.prototype.animate;Element.prototype.animate=function(k,o){let a=an.call(this,k,o);if(o&&typeof o==='object')window.wa.push([Math.round(performance.now()),id(this),o.duration,o.easing,Array.isArray(k)?k.slice(-1)[0]:Object.keys(k||{}).slice(0,9)]);return a;};});
await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForTimeout(500);  await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:5000});await page.locator('[data-solis-lens-target=operations]').waitFor();await page.waitForTimeout(900);

const snapshot=()=>page.evaluate(()=>JSON.stringify([localStorage.getItem('local_transactions'),localStorage.getItem('local_settings')]));
const cases=[];const shown=locator=>locator.filter({visible:true}).first();
const settings=shown(page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/}));await settings.click();
const data=shown(page.getByRole('button',{name:/^Управление данными/}));await data.waitFor({timeout:8000});await data.click();
for(const [kind,title,button] of [['export','Период экспорта','Экспорт операций'],['delete','Период удаления','Удалить операции за период']]){
 const opener=shown(page.getByRole('button',{name:new RegExp('^'+button)})),dlg=page.getByRole('dialog',{name:title,exact:true});
 const ledger=await snapshot(),shell=page.locator('[data-solis-modal-surface="settings-editor"]');
 await opener.click();await dlg.waitFor({state:'visible',timeout:6500});await page.waitForTimeout(430);assert.ok(await dlg.evaluate(n=>n.contains(document.activeElement)));
 const arm=async()=>await dlg.evaluate(n=>{const owner=n.closest('[data-solis-overlay-present]');window.__close=null;const ob=new MutationObserver(()=>{if(owner.getAttribute('data-solis-overlay-present')!=='false')return;ob.disconnect();window.__close={role:n.getAttribute('role'),content:n.textContent.trim(),buttons:n.querySelectorAll('button,input,select,textarea').length,inert:owner.hasAttribute('inert'),pointer:getComputedStyle(owner).pointerEvents,height:n.offsetHeight};});ob.observe(owner,{attributes:true,attributeFilter:['data-solis-overlay-present']});});
 await arm();await page.keyboard.press('Escape');await dlg.waitFor({state:'detached',timeout:3000});const exit=await page.evaluate(()=>window.__close);
 if(!reduce){assert.ok(exit,kind+' must project closing shell');assert.deepEqual([exit.role,exit.content,exit.buttons,exit.inert,exit.pointer],[null,'',0,true,'none']);assert.ok(exit.height>0);}
 await opener.click();await dlg.waitFor({state:'visible'});await page.waitForTimeout(450);assert.equal(await shell.count(),1);
 await arm();await dlg.locator('[aria-label="Закрыть форму"]').click();await shell.waitFor({state:'detached',timeout:3500});
 assert.ok(await opener.evaluate(n=>n===document.activeElement),kind+' opener restored');assert.equal(await snapshot(),ledger);
 cases.push({kind,exit,ledgerSettingsUnchanged:true,focusRestored:true});
}
assert.equal(errors.length,0,JSON.stringify(errors));
result.push({width,reduce,cases,errors});if(output)fs.writeFileSync(output,JSON.stringify(result,null,2));await page.close();
}
await browser.close();console.log(result.map(({width,reduce,cases})=>({width,reduce,passed:cases.length})));
})().catch(e=>{console.error(e);process.exit(1);})
