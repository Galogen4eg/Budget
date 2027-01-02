// Native chromium: synthetic local demo, intercepted static assets only.
// Never press final destructive confirmation; exercise actual export download.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const dist=process.env.SOLIS_TEST_DIST||fileURLToPath(new URL('../dist',import.meta.url));
const root='http://127.0.0.1:48742';
const day='2027-01-01';
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
try {
 for(const [timezoneId,width,height] of [['UTC',1440,900],['America/Los_Angeles',390,844],['Europe/Moscow',1440,900]]) {
  const page=await browser.newPage({timezoneId,viewport:{width,height},reducedMotion:'reduce',acceptDownloads:true,serviceWorkers:'block'});
  try {
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',async r=>{
    const url=new URL(r.request().url());if(url.origin!==root)return r.abort();
    const path=url.pathname==='/'?'/index.html':url.pathname;
    const type={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',webmanifest:'application/manifest+json',woff2:'font/woff2'}[path.split('.').pop()]||'application/octet-stream';
    try{return r.fulfill({body:await fs.readFile(dist+path),contentType:type});}catch{return r.fulfill({status:404,body:''});}
   });
   await page.addInitScript(day=>{
    const original=matchMedia.bind(window);
    window.matchMedia=q=>{const r=original(q);return q==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};
    const row=(id,date)=>({id,date,type:'expense',amount:1.25,category:'food',memberId:'m1',note:id});
    const rows=[row('old',new Date(2026,11,31,23,59,59,999).toISOString()),row('first',new Date(2027,0,1,0,0,0,0).toISOString()),{...row('literal',day),amount:-1.25,type:'legacy',bankMeta:{unchanged:true}},row('last',new Date(2027,0,1,23,59,59,999).toISOString()),row('next',new Date(2027,0,2,0,0,0,0).toISOString()),row('offset','2027-01-01T00:30:00+03:00'),row('ambiguous','2027-01-01T12:00:00'),row('bad','2027-02-30'),row('missing',undefined),row('null',null),row('empty','')];
    window.originalRows=JSON.parse(JSON.stringify(rows));
    if(!sessionStorage.getItem('period-seeded')){localStorage.setItem('local_transactions',JSON.stringify(rows));sessionStorage.setItem('period-seeded','true');}localStorage.setItem('local_settings',JSON.stringify({theme:'light',initialBalance:1000,defaultBudgetMode:'family',privacyMode:false,startTab:'overview'}));
    localStorage.setItem('local_members',JSON.stringify([{id:'m1',name:'QA',userId:'demo-local-user',color:'#4A7C59',isAdmin:true}]));
    localStorage.setItem('theme','light');
   },day);
   await page.goto(root,{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:15000});
   await page.locator('[data-solis-lens-target=operations]').waitFor({timeout:15000});
   const fixture=await page.evaluate(()=>JSON.parse(localStorage.getItem('local_transactions')));
   assert.equal(fixture.length,11);assert.deepEqual(fixture,await page.evaluate(()=>window.originalRows));
   const expected=['first','literal','last',...(timezoneId==='Europe/Moscow'?['offset']:[])];
   const shown=l=>l.filter({visible:true}).first();
   await shown(page.getByRole('button',{name:/^(Настройки|Настройки и профиль)$/})).click();
   await shown(page.getByRole('button',{name:/^Управление данными/})).click();
   const fill=async dialog=>{await dialog.getByLabel('Начало периода').fill(day);await dialog.getByLabel('Конец периода').fill(day);};
   await shown(page.getByRole('button',{name:/^Экспорт операций/})).click();
   const archive=page.getByRole('dialog',{name:'Период экспорта',exact:true});await archive.waitFor();await fill(archive);
   await archive.getByRole('status').filter({hasText:'Операций за период: '+expected.length}).waitFor();
   await archive.getByText('Без однозначной даты: 5',{exact:false}).waitFor();
   const [download]=await Promise.all([page.waitForEvent('download'),archive.getByRole('button',{name:'Экспортировать JSON',exact:true}).click()]);
   assert.equal(download.suggestedFilename(),'terra-archive-2027-01-01-2027-01-01.json');
   assert.deepEqual(JSON.parse(await fs.readFile(await download.path(),'utf8')),fixture.filter(x=>expected.includes(x.id)));
   await download.delete();await archive.getByRole('button',{name:'Закрыть форму'}).click();await archive.waitFor({state:'hidden'});
   await shown(page.getByRole('button',{name:/^Удалить операции за период/})).click();
   const deletion=page.getByRole('dialog',{name:'Период удаления',exact:true});await deletion.waitFor();await fill(deletion);
   await deletion.getByRole('status').filter({hasText:'Операций за период: '+expected.length}).waitFor();
   await deletion.getByRole('button',{name:'Очистить историю за период'}).click();
   await deletion.getByRole('alert').filter({hasText:'Будут удалены операции за выбранный период: '+expected.length}).waitFor();
   const confirm=deletion.getByRole('button',{name:'Удалить ('+expected.length+')?',exact:true});await confirm.waitFor();assert.equal(await confirm.isDisabled(),true);
   await deletion.getByRole('button',{name:'Отмена',exact:true}).click();
   await deletion.getByLabel('Начало периода').fill('2027-01-02');
   await deletion.getByRole('status').filter({hasText:'Проверьте диапазон дат.'}).waitFor();
   assert.equal(await deletion.getByRole('button',{name:'Очистить историю за период'}).isDisabled(),true);
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('local_transactions'))),fixture);
   await page.reload({waitUntil:'domcontentloaded'});
   const demo=page.getByRole('button',{name:/Локальный демо-режим/}),lens=page.locator('[data-solis-lens-target=operations]');
   await demo.or(lens).first().waitFor({timeout:15000});if(await demo.isVisible())await demo.click();
   await lens.waitFor({timeout:15000});
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('local_transactions'))),fixture);
   assert.deepEqual(errors,[]);
   console.log('PASS',timezoneId,width,JSON.stringify(expected),'5 excluded; raw signed metadata preserved; native download exact; delete count and cancel; storage unchanged');
  } finally {await page.close();}
 }
} finally {await browser.close();}
