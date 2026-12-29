import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const url=process.env.WARM_CANDIDATE_URL||'http://127.0.0.1:4246';
assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname));
const browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
const results=[];
await mkdir('artifacts/warm-stage2-edges',{recursive:true});
try{
 for(const [name,balance] of [['large',1234567890.07],['negative',-12345.67],['zero',0],['kopeck',.01]]) for(const [width,height,theme] of [[320,700,'light'],[1366,768,'dark']]){
  const context=await browser.newContext({viewport:{width,height},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block'});
  const page=await context.newPage();const result={name,balance,width,theme};
  await page.route('**/*',route=>{const req=route.request(),o=new URL(req.url()).origin;return o===url||(req.method()==='GET'&&['https://fonts.googleapis.com','https://fonts.gstatic.com'].includes(o))?route.continue():route.abort();});
  await page.addInitScript(({theme,balance})=>{
   const date=new Date().toISOString();localStorage.setItem('local_transactions',JSON.stringify([{id:'qa-edge-in',amount:1,type:'income',category:'salary',memberId:'m1',date},{id:'qa-edge-out',amount:1,type:'expense',category:'food',memberId:'m1',date}]));localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:balance,enableSmartReserve:false,manualReservedAmount:0,savingsRate:0,mandatoryExpenses:[]}));
   localStorage.setItem('theme',theme);
   const original=window.matchMedia.bind(window);window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
  },{theme,balance});
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Локальный демо-режим/}).click();
   const root=page.getByTestId('overview-scroll-container');await root.waitFor({state:'visible'});
   const amount=root.locator('.terra-overview-main-amount:visible').first(),value=amount.locator('[data-warm-money-value]');
   await value.waitFor({state:'attached'});await page.evaluate(()=>document.fonts.ready);
   const expected=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:Math.round(Math.abs(balance)*100)%100?2:0,maximumFractionDigits:2}).format(balance)+' ₽';
   assert.equal(await value.textContent(),expected);
   result.geometry=await amount.evaluate(e=>{const rect=e.getBoundingClientRect();const mask=[...e.querySelectorAll('.warm-digit-mask')].map(n=>n.getBoundingClientRect());return {text:e.querySelector('[data-warm-money-value]').textContent,overflow:e.scrollWidth-e.clientWidth,rootOverflow:e.closest('[data-testid="overview-scroll-container"]').scrollWidth-e.closest('[data-testid="overview-scroll-container"]').clientWidth,within:mask.every(m=>m.left>=rect.left-1&&m.right<=rect.right+1),maskCount:mask.length,currencyInLastGroup:Boolean(e.querySelector('.warm-money-group:last-child .warm-rolling-currency')),rect:rect.toJSON(),negative:e.dataset.negative};});
   assert.ok(result.geometry.overflow<=2&&result.geometry.rootOverflow<=2&&result.geometry.within&&result.geometry.currencyInLastGroup,JSON.stringify(result.geometry));
   assert.equal(result.geometry.negative,String(balance<0));await root.evaluate(e=>e.scrollTop=0);
   await page.screenshot({path:'artifacts/warm-stage2-edges/'+name+'-'+width+'-'+theme+'.png',animations:'disabled'});result.status='PASS';
  }catch(error){result.status='FAIL';result.error=String(error);console.error(name,width,error);}
  finally{results.push(result);console.log(JSON.stringify(result));await context.close();}
 }
}finally{await browser.close();await writeFile('artifacts/warm-stage2-edges/result.json',JSON.stringify(results,null,2));}
assert.ok(results.every(x=>x.status==='PASS'),'Financial edge view failed');
