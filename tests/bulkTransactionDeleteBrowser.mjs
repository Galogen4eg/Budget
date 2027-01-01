// Native local-demo verification only: all network routes except static
// fixtures are aborted. The final destructive action must be disabled.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const root='http://127.0.0.1:48743',dist=process.env.SOLIS_TEST_DIST||fileURLToPath(new URL('../dist',import.meta.url));
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
try {
 for(const [width,height] of [[1440,900],[390,844]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});
  try{
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==root)return r.abort();
    const path=url.pathname==='/'?'/index.html':url.pathname;
    const type={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'}[path.split('.').pop()]||'application/octet-stream';
    try{return r.fulfill({body:await fs.readFile(dist+path),contentType:type});}catch{return r.fulfill({status:404,body:''});}
   });
   await page.addInitScript(()=>{
    const original=matchMedia.bind(window);
    window.matchMedia=q=>{const r=original(q);return q==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};
    const row=(id,change={})=>({id,date:'2027-01-01',type:'expense',amount:100,category:'food',memberId:'m1',note:id,rawNote:'BANK TEST',...change});
    const rows=[row('keep'),row('remove'),row('negative',{amount:-100}),row('protected',{linkedGoalId:'g'}),row('other',{date:'2027-02-01',amount:111,rawNote:'different'})];
    localStorage.setItem('local_transactions',JSON.stringify(rows));localStorage.setItem('local_settings',JSON.stringify({theme:'light',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));
    localStorage.setItem('local_members',JSON.stringify([{id:'m1',name:'QA',userId:'demo-local-user',color:'#4A7C59',isAdmin:true}]));
    localStorage.setItem('theme','light');
   });
   await page.goto(root,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:15000});
   await page.locator('[data-solis-lens-target=operations]').waitFor({timeout:15000});
   const before=await page.evaluate(()=>localStorage.getItem('local_transactions'));
   const show=l=>l.filter({visible:true}).first();
   await show(page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/})).click();
   await show(page.getByRole('button',{name:/^Управление данными/})).click();
   await page.getByRole('button',{name:'Найти дубли',exact:true}).click();
   const dlg=page.getByRole('dialog',{name:'Проверка возможных дублей',exact:true});await dlg.waitFor();
   assert.equal(await dlg.getByRole('button',{name:/Выбрать для удаления: negative/}).count(),0);
   const pick=id=>dlg.getByRole('button',{name:new RegExp('^Выбрать для удаления: '+id+',')});
   await pick('protected').click();await dlg.getByRole('button',{name:'Удалить выбранные (1)'}).click();
   await page.locator('[data-sonner-toast]').filter({hasText:'Есть связанные платежи или переводы'}).waitFor();
   assert.equal(await dlg.getByRole('button',{name:/Подтвердить удаление/}).count(),0);
   await dlg.getByRole('button',{name:'Снять выбор (1)'}).click();
   await pick('remove').click();await dlg.getByRole('button',{name:'Удалить выбранные (1)'}).click();
   const final=dlg.getByRole('button',{name:'Подтвердить удаление (1)'});
   await final.waitFor();assert.equal(await final.isDisabled(),true);
   await dlg.getByText('В демонстрационном режиме удаление недоступно.').waitFor();
   await dlg.getByRole('button',{name:'Отмена удаления'}).click();await dlg.getByRole('button',{name:'Снять выбор (1)'}).click();
   assert.equal(await pick('remove').getAttribute('aria-pressed'),'false');
   await pick('remove').click();await dlg.getByRole('button',{name:'Удалить выбранные (1)'}).click();await final.waitFor();
   // An external privacy change is reproduced using the actual header handler
   // while the modal is open. No mutation of React state or hidden test API.
   await page.evaluate(()=>{
    window.privacyFrames=[];
    const sample=()=>{if(document.querySelector('[data-solis-privacy="true"]'))window.privacyFrames.push({rawPanels:document.querySelectorAll('[data-solis-modal-surface="duplicates"]').length,rawButtons:document.querySelectorAll('[aria-label^="Выбрать для удаления:"]').length});};
    window.privacyObserver=new MutationObserver(sample);window.privacyObserver.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['data-solis-privacy']});
    const frame=()=>{sample();window.privacyFrame=requestAnimationFrame(frame);};window.privacyFrame=requestAnimationFrame(frame);
   });
   await page.locator('[data-solis-header] [aria-label="Скрыть суммы"]').evaluate(button=>button.click());
   await page.locator('[data-solis-privacy="true"]').waitFor();await dlg.waitFor({state:'hidden'});
   assert.equal(await page.locator('[data-solis-modal-surface="duplicates"]').count(),0);
   assert.equal(await page.getByRole('button',{name:/Выбрать для удаления:/}).count(),0);
   await page.locator('[data-solis-header] [aria-label="Показать суммы"]').evaluate(button=>button.click());
   await page.locator('[data-solis-privacy="false"]').waitFor();
   const privacyFrames=await page.evaluate(()=>{window.privacyObserver.disconnect();cancelAnimationFrame(window.privacyFrame);return window.privacyFrames;});
   assert.ok(privacyFrames.length>0);assert.ok(privacyFrames.every(frame=>frame.rawPanels===0&&frame.rawButtons===0),JSON.stringify(privacyFrames));
   assert.equal(await dlg.count(),0,'Unhiding does not revive a frozen review');
   await page.getByRole('button',{name:'Найти дубли',exact:true}).click();await dlg.waitFor();
   assert.equal(await pick('remove').getAttribute('aria-pressed'),'false');
   await dlg.getByRole('button',{name:'Закрыть проверку дублей'}).click();await dlg.waitFor({state:'hidden'});
   assert.equal(await page.evaluate(()=>localStorage.getItem('local_transactions')),before);
   assert.deepEqual(errors,[]);
   console.log('PASS',width,'raw negative not candidate, protected denied, explicit frozen review, demo final disabled, mid-open privacy no raw frames, reopen fresh, storage unchanged');
  }finally{await page.close();}
 }
}finally{await browser.close();}
