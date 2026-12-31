// Real UI open/Escape/reopen/cancel; local built assets, synthetic demo only. Never confirms a destructive operation.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
const dist=fileURLToPath(new URL('../dist',import.meta.url));
const output=process.env.SOLIS_BILL_REVIEW_OUTPUT;
const url='http://127.0.0.1:48737'; (async()=>{
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const result=[];
for(const [width,height,reduce] of [[1440,900,false],[390,844,true]]){
const page=await browser.newPage({viewport:{width,height},reducedMotion:reduce?'reduce':'no-preference',serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==url)return r.abort(); const pathname=u.pathname==='/'?'/index.html':u.pathname; const f=dist+pathname; if(!fs.existsSync(f))return r.fulfill({status:404,body:''});const mime={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'}[pathname.split('.').pop()]||'application/octet-stream';await r.fulfill({body:fs.readFileSync(f),contentType:mime});});await page.addInitScript(()=>{const original=matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(target,key){const x=Reflect.get(target,key,target);return key==='matches'?true:typeof x==='function'?x.bind(target):x;}}):r;};localStorage.setItem('theme','dark');localStorage.setItem('local_settings',JSON.stringify({theme:'dark',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));localStorage.setItem('local_transactions','[]');window.events=[];window.wa=[];const id=e=>!e?'':e.getAttribute('data-solis-modal-surface')||((e.getAttribute('aria-hidden')==='true'&&e.nextElementSibling?.getAttribute('data-solis-modal-surface'))?(e.nextElementSibling.getAttribute('data-solis-modal-surface')+':scrim'):'')||e.getAttribute('data-tab-panel')||e.getAttribute('data-testid')||e.id||e.classList?.value.slice(0,100);for(const tp of ['animationstart','transitionrun'])document.addEventListener(tp,e=>window.events.push([Math.round(performance.now()),e.type,e.animationName||e.propertyName,id(e.target)]),true);const an=Element.prototype.animate;Element.prototype.animate=function(k,o){let a=an.call(this,k,o);if(o&&typeof o==='object')window.wa.push([Math.round(performance.now()),id(this),o.duration,o.easing,Array.isArray(k)?k.slice(-1)[0]:Object.keys(k||{}).slice(0,9)]);return a;};});
await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForTimeout(500);  await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:5000});await page.locator('[data-solis-lens-target=operations]').waitFor();await page.waitForTimeout(900);

const snapshot=()=>page.evaluate(()=>JSON.stringify([localStorage.getItem('local_transactions'),localStorage.getItem('local_settings')]));
const cases=[];const shown=locator=>locator.filter({visible:true}).first();
async function exercise(kind,opener,closer) {
 const panel=page.locator('[data-solis-modal-surface='+kind+'][role=dialog]'),shell=page.locator('[data-solis-modal-surface='+kind+']');
 const ledger=await snapshot(),start=await page.evaluate(()=>window.wa.length);
 await opener.click();await panel.waitFor({state:'visible',timeout:6500});await page.waitForTimeout(430);
 assert.ok(await panel.evaluate(n=>n.contains(document.activeElement)),kind+': initial focus');
 const size=await panel.evaluate(n=>[n.offsetWidth,n.offsetHeight]);const name=panel.locator('#paymentName');
 if(kind==='mandatory'){assert.equal(await name.inputValue(),'');await name.fill('Unsubmitted QA fixture');}
 const arm=async()=>await panel.evaluate(n=>{const owner=n.closest('[data-solis-overlay-present]'),bg=n.previousElementSibling;window.__close=null;window.__frames=[];const ob=new MutationObserver(()=>{if(owner.getAttribute('data-solis-overlay-present')!=='false')return;ob.disconnect();window.__close={role:n.getAttribute('role'),content:n.textContent.trim(),buttons:n.querySelectorAll('button,input,select,textarea').length,inert:owner.hasAttribute('inert'),pointer:getComputedStyle(owner).pointerEvents,height:n.offsetHeight};const begin=performance.now();const tick=()=>{if(!n.isConnected)return;const s=getComputedStyle(n);window.__frames.push([Math.round(performance.now()-begin),+s.opacity,s.transform,+getComputedStyle(bg).opacity]);requestAnimationFrame(tick);};tick();});ob.observe(owner,{attributes:true,attributeFilter:['data-solis-overlay-present']});});
 await arm();await page.keyboard.press('Escape');await panel.waitFor({state:'detached',timeout:3000});
 const exit=await page.evaluate(()=>window.__close);
 if(!reduce){assert.ok(exit,kind+' must project closing shell');assert.deepEqual([exit.role,exit.content,exit.buttons,exit.inert,exit.pointer],[null,'',0,true,'none']);assert.ok(exit.height>0);}
 await opener.click();await panel.waitFor({state:'visible'});await page.waitForTimeout(450);assert.equal(await shell.count(),1);
 if(kind==='mandatory')assert.equal(await name.inputValue(),'','stale unsaved form');
 await arm();await panel.locator('[aria-label="'+closer+'"]').click();await shell.waitFor({state:'detached',timeout:3500});
 assert.ok(await opener.evaluate(n=>n===document.activeElement),kind+' opener restored');
 assert.equal(await snapshot(),ledger,kind+' changed persisted financial data');
 const native=await page.evaluate(start=>window.wa.slice(start).filter(x=>[220,260,360].includes(x[2])).map(x=>[x[1],x[2]]),start);
 const channels=native.filter(x=>x[0]===kind||x[0]===kind+':scrim');
 if(!reduce)assert.ok([220,260].every(t=>channels.some(x=>x[1]===t)),'missing motion channel: '+JSON.stringify(native));else assert.equal(channels.length,0);
 cases.push({kind,size,exit,native:channels,frames:await page.evaluate(()=>window.__frames),focusRestored:true,ledgerSettingsUnchanged:true});
}
await page.locator('[data-solis-hub-button=finance]').click();
const add=shown(page.getByRole('button',{name:'Добавить обязательный платёж'}));await add.waitFor({timeout:8000});await exercise('mandatory',add,'Закрыть');
const settings=shown(page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/}));await settings.click();
const data=shown(page.getByRole('button',{name:/^Управление данными/}));await data.waitFor({timeout:8000});await data.click();
const dup=shown(page.getByRole('button',{name:'Найти дубли',exact:true}));await dup.waitFor({timeout:8000});await exercise('duplicates',dup,'Закрыть проверку дублей');
assert.equal(errors.length,0,JSON.stringify(errors));
result.push({width,reduce,cases,errors});if(output)fs.writeFileSync(output,JSON.stringify(result,null,2));await page.close();
}
await browser.close();console.log(result.map(({width,reduce,cases})=>({width,reduce,passed:cases.length})));
})().catch(e=>{console.error(e);process.exit(1);})
