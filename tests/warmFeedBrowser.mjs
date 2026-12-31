import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const url=process.env.WARM_CANDIDATE_URL||'http://127.0.0.1:4297';assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname));
const out='artifacts/warm-stage6-matrix';await mkdir(out,{recursive:true});const results=[];
const browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
try{for(const width of [320,390,1366,1920])for(const theme of ['light','dark']){
 if(process.env.WARM_TEST_CASE&&process.env.WARM_TEST_CASE!==width+'-'+theme)continue;const height=width===320?700:width===390?844:width===1366?768:1080,context=await browser.newContext({viewport:{width,height},colorScheme:theme,serviceWorkers:'block',hasTouch:width<768,timezoneId:'Europe/Moscow'}),page=await context.newPage(),result={width,height,theme,status:'PENDING'};
 try{
 page.on('pageerror',e=>console.error('PAGEERROR',e.stack));page.on('console',m=>{if(m.type()==='error')console.error('BROWSER',m.text());});
 await page.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());
 await page.addInitScript(theme=>{const now=new Date(),date=(offset)=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset,12).toISOString();
 localStorage.setItem('theme',theme);localStorage.setItem('local_settings',JSON.stringify({theme,defaultBudgetMode:'family',startTab:'overview',initialBalance:100,targetMonthlyBudget:50,privacyMode:false}));
 localStorage.setItem('local_transactions',JSON.stringify([{id:'first',amount:12.34,type:'expense',category:'food',memberId:'m1',note:'Покупка с длинным названием в продуктовом магазине',date:date(0)},{id:'second',amount:3.21,type:'income',category:'salary',memberId:'m1',note:'Возврат',date:date(-1)},{id:'third',amount:.01,type:'expense',category:'food',memberId:'m1',note:'Кофе',date:date(-1)}]));
 const original=window.matchMedia.bind(window);window.matchMedia=query=>{const r=original(query);return query==='(display-mode: standalone)'?new Proxy(r,{get(t,k){const v=k==='matches'?true:Reflect.get(t,k,t);return typeof v==='function'?v.bind(t):v;}}):r;};},theme);
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Локальный демо-режим/}).click();await page.locator('[data-solis-hub-button=operations]').click();await page.getByRole('button',{name:'Расширенная лента',exact:true}).click();
 const feed=page.getByTestId('transaction-drilldown'),groups=feed.locator('[data-warm-feed-groups]');await groups.waitFor();await groups.locator('[data-warm-feed-row]').first().waitFor();await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(300);
 assert.equal(await groups.locator('[data-warm-feed-row]').count(),3);assert.equal(await groups.locator('[data-drilldown-day]').count(),2);assert.equal(await groups.locator('[data-feed-action]').count(),0);
 assert.match(await groups.innerText(),/Сегодня/);assert.match(await groups.innerText(),/Вчера/);assert.match(await groups.innerText(),/12,34/);
 const geometry=await groups.evaluate(e=>{const r=e.getBoundingClientRect();return {width:r.width,overflow:e.scrollWidth-e.clientWidth,rows:[...e.querySelectorAll('[data-warm-feed-row]')].map(e=>{const b=e.getBoundingClientRect();return {width:b.width,height:b.height,overflow:e.scrollWidth-e.clientWidth};})}});assert.ok(geometry.overflow<=1&&geometry.rows.every(r=>r.height>=44&&r.overflow<=1),JSON.stringify(geometry));result.geometry=geometry;
 await page.screenshot({path:out+'/'+width+'-'+theme+'-feed.png'});
 const search=feed.getByRole('textbox').first();await search.fill('Кофе');await page.waitForFunction(()=>document.querySelectorAll('[data-warm-feed-row]').length===1);assert.equal(await groups.locator('[data-warm-feed-row]').count(),1);await search.fill('неизвестный итог');await feed.getByTestId('drilldown-empty').waitFor();await search.fill('');await page.waitForFunction(()=>document.querySelectorAll('[data-warm-feed-row]').length===3);assert.equal(await groups.locator('[data-warm-feed-row]').count(),3);result.status='PASS';console.log('PASS',width,theme,JSON.stringify(geometry));
 }catch(e){result.status='FAIL';result.error=String(e);console.error(width,theme,e);await page.screenshot({path:out+'/'+width+'-'+theme+'-failure.png'}).catch(()=>{});}finally{results.push(result);await context.close();}
}}finally{await browser.close();await writeFile(out+'/result.json',JSON.stringify(results,null,2));}if(results.some(r=>r.status!=='PASS'))process.exitCode=1;
