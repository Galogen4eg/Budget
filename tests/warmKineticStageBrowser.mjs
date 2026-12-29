import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
const origins=[['baseline',process.env.WARM_BASE_URL||'http://127.0.0.1:4175'],['candidate',process.env.WARM_CANDIDATE_URL||'http://127.0.0.1:4176']];
for(const [,url] of origins) assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname),'Only loopback builds can be tested');
const results=[];
const browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
await mkdir('artifacts/warm-kinetic',{recursive:true});
try {
 for(const [width,height] of [[320,700],[390,844],[1366,768],[1920,1080]]) for (const theme of ['light','dark']) {
  for(const [name,url] of origins) {
   const context=await browser.newContext({viewport:{width,height},colorScheme:theme,reducedMotion:'reduce',serviceWorkers:'block',hasTouch:width<768});
   const page=await context.newPage();const errors=[];
   page.on('pageerror',error=>errors.push(String(error)));
   await page.route('**/*',route=>{
    const req=route.request(),origin=new URL(req.url()).origin;
    return origin===url||(req.method()==='GET'&&((origin==='https://fonts.googleapis.com'&&req.resourceType()==='stylesheet')||(origin==='https://fonts.gstatic.com'&&req.resourceType()==='font')))?route.continue():route.abort();
   });
   await page.addInitScript(({theme})=>{
    const now=new Date(),date=off=>new Date(now.getFullYear(),now.getMonth(),Math.max(1,now.getDate()-off),12).toISOString();
    const rows=[['salary',142800,'income','salary','m1','Зарплата',6],['food1',2450.50,'expense','food','m1','Продукты',0],['food2',3240.25,'expense','food','m2','Супермаркет',2],['transport1',650,'expense','transport','m2','Транспорт',1],['transport2',1800,'expense','transport','m1','Такси',4]].map(([id,amount,type,category,memberId,note,off])=>({id:'warm-'+id,amount,type,category,memberId,note,date:date(off)}));
    localStorage.setItem('local_transactions',JSON.stringify(rows));localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:35000,savingsAccountOpening:{amount:125000,date:date(6).slice(0,10)}}));localStorage.setItem('theme',theme);
    // Match the repository's existing smoke fixture: demo is offered only for
    // an installed PWA. No live credentials are supplied.
    const original=window.matchMedia.bind(window);
    window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
   },{theme});
   const result={name,width,height,theme};
   try{
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:20000});
    await page.getByRole('button',{name:/Локальный демо-режим/}).click({timeout:20000});
    const root=page.getByTestId('overview-scroll-container');await root.waitFor({state:'visible',timeout:15000});
    const balance=root.locator('.terra-overview-main-amount:visible').first();
    await balance.waitFor({state:'visible'});
    await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(resolve=>setTimeout(resolve,3000))]));
    await root.evaluate(el=>el.scrollTop=0);
    result.geometry=await root.evaluate(el=>{
     const visible=q=>[...el.querySelectorAll(q)].find(e=>e.getBoundingClientRect().width>0);
     const amount=visible('.terra-overview-main-amount'),chart=visible('[data-testid^="overview-chart-"]'),funds=visible('[data-overview-summary-zone="balance"]'),period=visible('[data-overview-summary-zone="period"]'),day=visible('[data-testid="overview-daily-summary"]'),scope=visible('[data-testid^="overview-scope-"]');
     const geom=e=>e?{x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,overflow:e.scrollWidth-e.clientWidth}:null;
     const s=getComputedStyle(amount);
     const fingerprint=Object.fromEntries(['[data-overview-month-money]','[data-testid="overview-month-result"]','[data-testid="overview-daily-summary"]','[data-testid="overview-savings-account"]','.terra-overview-reserve-link','.heritage-ledger'].map(q=>{const target=visible(q);if(!target)return [q,null];const clone=target.cloneNode(true);clone.querySelector('[data-warm-monthly-limit]')?.remove();return [q,clone.textContent];}));
     return {root:geom(el),amount:geom(amount),chart:geom(chart),funds:geom(funds),period:geom(period),day:geom(day),scope:geom(scope),bg:getComputedStyle(el).backgroundColor,font:s.fontFamily,fontSize:s.fontSize,weight:s.fontWeight,numeric:s.fontVariantNumeric,interLoaded:[...document.fonts].some(f=>f.family.replace(/["']/g,'')==='Inter'&&f.status==='loaded'),fingerprint,aura:getComputedStyle(el,'::before').backgroundImage,motion:getComputedStyle(el,'::before').transitionDuration,value:amount.querySelector('[data-warm-money-value]')?.textContent??amount.textContent};
    });
    await page.screenshot({path:'artifacts/warm-kinetic/'+name+'-'+width+'-'+theme+'.png',animations:'disabled'});
    assert.ok(result.geometry.root.overflow<=2,JSON.stringify(result.geometry));
    assert.ok(result.geometry.amount.overflow<=2,JSON.stringify(result.geometry));
    const privacy=root.getByRole('button',{name:'Скрыть суммы',exact:true}).filter({visible:true}).first();
    await privacy.click();await page.waitForFunction(()=>[...document.querySelectorAll('.terra-overview-main-amount')].filter(e=>e.getBoundingClientRect().width>0).every(e=>e.textContent==='••••••'));
    result.privateText=await balance.textContent();
    result.privateAura=await root.getAttribute('data-warm-aura');
    result.privateFinancialText=await root.locator('.terra-overview-main-amount:visible,[data-overview-month-money]:visible,[data-testid="overview-month-result"]:visible,[data-testid="overview-daily-summary"]:visible,[data-testid="overview-savings-account"]:visible,.terra-overview-reserve-link:visible').allInnerTexts();
    assert.ok(result.privateFinancialText.every(s=>!/[0-9][0-9\s,.]*\s*₽/.test(s)),JSON.stringify(result.privateFinancialText));
    await page.screenshot({path:'artifacts/warm-kinetic/'+name+'-'+width+'-'+theme+'-private.png',animations:'disabled'});
    if(name==='candidate'){
     assert.equal(result.geometry.bg,theme==='light'?'rgb(246, 243, 236)':'rgb(32, 30, 27)');
     assert.match(result.geometry.font,/Inter/);
     assert.equal(result.geometry.interLoaded,true,'Local Inter font failed to load');
     assert.equal(result.geometry.weight,'600');
     assert.equal(result.geometry.numeric,'tabular-nums');
     assert.equal(result.geometry.motion,'0s');
     assert.equal(result.privateAura,'neutral');
     const base=results.find(r=>r.name==='baseline'&&r.width===width&&r.theme===theme);
     assert.equal(result.geometry.value,base.geometry.value,'Financial headline changed');
     assert.deepEqual(result.geometry.fingerprint,base.geometry.fingerprint,'Other financial labels/values changed');
     if(width>=390)assert.ok(result.geometry.chart.y<result.geometry.root.y+result.geometry.root.h,'Leading chart missing from first viewport');
    }
    assert.deepEqual(errors,[]);
    result.status='PASS';
   }catch(error){result.status='FAIL';result.error=String(error);await page.screenshot({path:'artifacts/warm-kinetic/'+name+'-'+width+'-'+theme+'-failure.png'}).catch(()=>{});console.error(name,width,theme,result.error);}
   finally{results.push(result);console.log(JSON.stringify(result));await context.close();}
  }
 }
}finally {await browser.close();await writeFile('artifacts/warm-kinetic/result.json',JSON.stringify(results,null,2));}
assert.ok(results.every(r=>r.status==='PASS'),'Unexpected local visual/behavior case failure');
