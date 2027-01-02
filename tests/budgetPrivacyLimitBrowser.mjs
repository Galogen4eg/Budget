// Actual built UI: the same limit editor must respect hidden amounts in both routes.
// Local DEMO only; all non-loopback requests aborted; no authenticated data or writes.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {clickIslandRoute} from './islandNavigation.mjs';
import {fixtureCategories} from './fixtures/realisticFamily.mjs';
const dist=fileURLToPath(new URL('../dist/',import.meta.url)),origin='http://127.0.0.1:48763';
const mime={html:'text/html',js:'application/javascript',css:'text/css',json:'application/json',svg:'image/svg+xml',woff2:'font/woff2'};
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox','--disable-gpu']});
const results=[];const shown=l=>l.filter({visible:true}).first();
const modes=[['desktop',1440,900],['mobile',390,844]];
try{for(const [layout,width,height] of modes){for(const route of ['dashboard','limits']){
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 try{
 await page.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();const f=path.resolve(dist,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.slice(1)));if(!f.startsWith(dist)||!fs.existsSync(f))return r.fulfill({status:404,body:''});return r.fulfill({body:fs.readFileSync(f),contentType:mime[path.extname(f).slice(1)]||'application/octet-stream'});});
 await page.addInitScript(({categories})=>{const original=matchMedia.bind(window);window.matchMedia=q=>{const r=original(q);return q==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};sessionStorage.clear();localStorage.setItem('local_transactions','[]');localStorage.setItem('local_settings',JSON.stringify({theme:'light',initialBalance:1000,defaultBudgetMode:'family',privacyMode:true,startTab:'overview',categoryBudgets:{food:9876.54}}));localStorage.setItem('local_members',JSON.stringify([{id:'self',userId:'demo-local-user',name:'QA',color:'#4A7C59'}]));localStorage.setItem('local_demo_categories',JSON.stringify(categories));},{categories:fixtureCategories});
 await page.goto(origin);await page.getByRole('button',{name:/Локальный демо-режим/}).click();await page.getByTestId('overview-scroll-container').waitFor({state:'visible'});
 if(route==='dashboard')await clickIslandRoute(page,'Бюджет');else{await page.locator('[data-solis-hub-button="operations"]').click();await shown(page.locator('[data-solis-section-button="categories"]')).click();await shown(page.getByRole('button',{name:'Настроить лимиты'})).click();await page.getByTestId('solis-limits-workspace').waitFor({state:'visible'});}
 const planning=shown(page.getByTestId('budget-planning')),row=planning.locator('[data-limit-category="food"]'),raw=planning.getByLabel('Лимит в месяц, ₽ (пустое поле — удалить)'),add=planning.getByRole('button',{name:'+ Лимит',exact:true});
 const header=page.locator('[data-solis-header]');const privacy=page.locator('[data-solis-shell]');await row.waitFor();
 assert.equal(await privacy.getAttribute('data-solis-privacy'),'true');assert.equal(await row.isDisabled(),true);assert.equal(await add.isDisabled(),true);assert.equal(await raw.count(),0);assert.ok((await planning.innerText()).includes('•••'));
 await header.getByRole('button',{name:'Показать суммы',exact:true}).click();await page.locator('[data-solis-shell][data-solis-privacy="false"]').waitFor();await row.click();await raw.waitFor();assert.equal(await raw.inputValue(),'9876.54');await raw.fill('111.37');
 await header.getByRole('button',{name:'Скрыть суммы',exact:true}).click();await page.locator('[data-solis-shell][data-solis-privacy="true"]').waitFor();await raw.waitFor({state:'detached'});assert.equal(await row.isDisabled(),true);assert.equal(await add.isDisabled(),true);assert.equal(await planning.getByRole('button',{name:'Сохранить лимит',exact:true}).count(),0);
 await header.getByRole('button',{name:'Показать суммы',exact:true}).click();await page.locator('[data-solis-shell][data-solis-privacy="false"]').waitFor();assert.equal(await raw.count(),0);await row.click();await raw.waitFor();assert.equal(await raw.inputValue(),'9876.54'); // discarded private draft, existing limit unchanged
 await raw.fill('111.37');await planning.getByRole('button',{name:'Сохранить лимит',exact:true}).click();await raw.waitFor({state:'detached'});await row.click();await raw.waitFor();assert.equal(await raw.inputValue(),'111.37');assert.deepEqual(errors,[]);
 results.push({layout,route,privacyBlocked:true,toggleClearsDraft:true,normalEditWorks:true,errors});
 }finally{await page.close();}
}}}finally{await browser.close();}
console.log(JSON.stringify(results,null,2));
