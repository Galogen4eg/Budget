import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const url=process.env.WARM_CANDIDATE_URL||'http://127.0.0.1:4206';
assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname),'Local synthetic app only');
await mkdir('artifacts/warm-stage2',{recursive:true});
const browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
const results=[];
const visible=locator=>locator.filter({visible:true}).first();
const exactValue=root=>visible(root.locator('.terra-overview-main-amount')).locator('[data-warm-money-value]');
const settings=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('local_settings')||'{}'));
const trans=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('local_transactions')||'[]'));
try{
 for(const [width,height] of [[320,700],[390,844],[768,1024],[1366,768],[1920,1080]])for(const theme of ['light','dark']){
  if(process.env.WARM_TEST_CASE&&process.env.WARM_TEST_CASE!==width+'-'+theme)continue;
  const context=await browser.newContext({viewport:{width,height},colorScheme:theme,reducedMotion:'no-preference',serviceWorkers:'block',hasTouch:width<768});
  const page=await context.newPage();const errors=[];const result={width,height,theme};
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',route=>{
    const req=route.request(),origin=new URL(req.url()).origin;
    return origin===url||(req.method()==='GET'&&((origin==='https://fonts.googleapis.com'&&req.resourceType()==='stylesheet')||(origin==='https://fonts.gstatic.com'&&req.resourceType()==='font')))?route.continue():route.abort();
  });
  await page.addInitScript(({theme})=>{
    if(!sessionStorage.getItem('warm-stage2-seeded')){
      const date=new Date(),dateISO=new Date(date.getFullYear(),date.getMonth(),date.getDate(),12).toISOString();
      localStorage.setItem('local_transactions',JSON.stringify([{id:'warm-stage2-original',type:'expense',amount:10.11,category:'food',memberId:'m1',note:'QA исходная операция',date:dateISO}]));
      localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:1000.10,targetMonthlyBudget:20,enableSmartReserve:false,manualReservedAmount:0,savingsRate:0,mandatoryExpenses:[]}));
      localStorage.setItem('theme',theme);sessionStorage.setItem('warm-stage2-seeded','true');
    }
    const original=window.matchMedia.bind(window);
    window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
  },{theme});
  const label=width+'-'+theme,shot=async name=>page.screenshot({path:'artifacts/warm-stage2/'+label+'-'+name+'.png',animations:'allow'});
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});
   const demo=page.getByRole('button',{name:/Локальный демо-режим/});
   const root=page.getByTestId('overview-scroll-container');
   await Promise.race([demo.waitFor({state:'visible',timeout:20000}),root.waitFor({state:'visible',timeout:20000})]);if(await demo.isVisible())await demo.click();
   await root.waitFor({state:'visible'});await exactValue(root).waitFor({state:'attached'});
   await page.evaluate(()=>document.fonts.ready);
   const initial=(await exactValue(root).textContent()).trim();result.initial=initial;
   assert.equal(initial,'989,99 ₽');
   const geometry=async()=>root.evaluate(el=>{
     const visible=q=>[...el.querySelectorAll(q)].find(e=>e.getBoundingClientRect().width>0);
     const amount=visible('.terra-overview-main-amount'),chart=visible('[data-testid^="overview-chart-"]'),mask=visible('.warm-digit-mask'),font=getComputedStyle(amount);
     const a=amount.getBoundingClientRect(),m=mask.getBoundingClientRect();
     return {rootOverflow:el.scrollWidth-el.clientWidth,amountOverflow:amount.scrollWidth-amount.clientWidth,maskHeight:m.height,fontSize:parseFloat(font.fontSize),chartY:chart.getBoundingClientRect().y,rootHeight:el.clientHeight,inter:[...document.fonts].some(f=>f.family.replace(/["']/g,'')==='Inter'&&f.status==='loaded')};
   });
   result.initialGeometry=await geometry();
   assert.ok(result.initialGeometry.rootOverflow<=2&&result.initialGeometry.amountOverflow<=2);
   assert.ok(Math.abs(result.initialGeometry.maskHeight-result.initialGeometry.fontSize*1.08)<1.5);
   await root.evaluate(el=>el.scrollTop=0);await shot('initial');
   const chart=visible(root.locator('[data-testid^="overview-chart-"]'));
   const dayGuide=await visible(chart.getByTestId('overview-chart-guide')).innerText();
   const toggle=visible(root.getByTestId('warm-limit-toggle'));
   assert.ok(await toggle.isEnabled(),'Monthly target editor unavailable');
   // Sample actual spring-driven disclosure height, not just CSS declarations.
   if(width===390&&theme==='light')await page.evaluate(()=>{
     const samples=[];window.__warmDisclosureFrames=samples;const start=performance.now();
     const tick=()=>{const editor=[...document.querySelectorAll('.warm-limit-editor')].find(e=>e.getBoundingClientRect().width>0),shell=editor?.querySelector('.warm-limit-shell');if(shell)samples.push({t:performance.now()-start,h:shell.getBoundingClientRect().height,open:shell.dataset.open});if(performance.now()-start<1000)requestAnimationFrame(tick);};requestAnimationFrame(tick);
   });
   await toggle.click();
   const panel=visible(root.getByTestId('warm-limit-panel'));
   if(width===390&&theme==='light'){
     await page.waitForTimeout(480);const samples=await page.evaluate(()=>window.__warmDisclosureFrames);
     const final=Math.max(...samples.map(s=>s.h));result.spring={sampleCount:samples.length,final,intermediate:samples.filter(s=>s.open==='true'&&s.h>4&&s.h<final-4).length};
     assert.ok(result.spring.intermediate>0&&final>100,JSON.stringify(result.spring));
   }
   const input=panel.getByTestId('warm-limit-exact'),range=panel.getByTestId('warm-limit-range');
   await input.fill('30,25');assert.equal(await range.inputValue(),'30.25','Slider clamped exact typed value');
   assert.match(await panel.getByTestId('warm-limit-preview').innerText(),/20,14 ₽/u);
   assert.equal((await settings(page)).targetMonthlyBudget,20,'Draft changed persisted settings');
   assert.equal(await visible(chart.getByTestId('overview-chart-guide')).innerText(),dayGuide);
   await chart.getByRole('button',{name:'Месяц',exact:true}).click();
   await chart.getByTestId('overview-chart-guide').waitFor({state:'visible'});
   assert.match(await chart.getByTestId('overview-chart-guide').innerText(),/Предпросмотр лимита: 30,25 ₽/u);
   await panel.scrollIntoViewIfNeeded();await shot('preview');
   await panel.getByRole('button',{name:'Отмена',exact:true}).click();
   await panel.waitFor({state:'hidden'});
   await page.waitForFunction(()=>[...document.querySelectorAll('.warm-limit-editor')].filter(e=>e.getBoundingClientRect().width>0).every(e=>e.querySelector('.warm-limit-shell').getBoundingClientRect().height<=1),null,{timeout:5000});
   result.closedShellHeight=await toggle.evaluate(e=>e.parentElement.querySelector('.warm-limit-shell').getBoundingClientRect().height);
   assert.equal((await settings(page)).targetMonthlyBudget,20);
   assert.match(await chart.getByTestId('overview-chart-guide').innerText(),/Лимит на месяц: 20 ₽/u);
   await toggle.click();await input.fill('-1');assert.ok(await panel.getByRole('button',{name:'Применить'}).isDisabled());await input.press('Escape');
   assert.equal(await toggle.getAttribute('aria-expanded'),'false');assert.ok(await toggle.evaluate(el=>document.activeElement===el));
   await toggle.click();await input.fill('30,25');await panel.getByRole('button',{name:'Применить'}).click();await panel.waitFor({state:'hidden'});
   await page.waitForFunction(()=>JSON.parse(localStorage.getItem('local_settings')).targetMonthlyBudget===30.25);
   result.applied=(await settings(page)).targetMonthlyBudget;
   assert.equal((await trans(page)).length,1);
   await chart.getByRole('button',{name:'День',exact:true}).click();assert.equal(await chart.getByTestId('overview-chart-guide').innerText(),dayGuide);
   const personal=visible(root.getByRole('button',{name:'Личный',exact:true})),family=visible(root.getByRole('button',{name:'Семейный',exact:true}));
   await personal.click();assert.equal(await root.locator('[data-warm-monthly-limit]').count(),0);
   await family.click();await toggle.waitFor({state:'visible'});
   // Local demo does not permit transaction mutations by design. Actual
   // confirmed ledger writes and animation are verified by the emulator suite.
   await toggle.click();await input.fill('17,01');
   await visible(root.getByRole('button',{name:'Скрыть суммы',exact:true})).click();
   await page.waitForFunction(()=>document.querySelector('[data-warm-private="true"]'));
   assert.equal(await root.locator('.warm-digit-track,[data-warm-money-value],[data-warm-monthly-limit]').count(),0);
   assert.equal(await root.evaluate(e=>getComputedStyle(e,'::before').transitionDuration),'0s');
   assert.equal(await visible(root.locator('.terra-overview-main-amount')).textContent(),'••••••');
   assert.equal(await root.getAttribute('data-warm-aura'),'neutral');
   assert.equal((await settings(page)).targetMonthlyBudget,30.25);
   await root.evaluate(el=>el.scrollTop=0);await shot('private');
   await visible(root.getByRole('button',{name:'Показать суммы',exact:true})).click();await exactValue(root).waitFor({state:'attached'});
   assert.equal(await exactValue(root).textContent(),'989,99 ₽');
   assert.equal((await trans(page)).length,1);
   await page.emulateMedia({reducedMotion:'reduce'});
   const motion=await visible(root.locator('.warm-digit-track')).evaluate(e=>getComputedStyle(e).transitionDuration);
   assert.equal(motion,'0s');result.reducedMotion=motion;
   await page.reload({waitUntil:'domcontentloaded'});
   await Promise.race([demo.waitFor({state:'visible',timeout:20000}),root.waitFor({state:'visible',timeout:20000})]);if(await demo.isVisible())await demo.click();
   await exactValue(root).waitFor({state:'attached'});
   assert.equal((await settings(page)).targetMonthlyBudget,30.25);
   assert.deepEqual(errors,[]);
   result.final=await exactValue(root).textContent();result.status='PASS';await root.evaluate(el=>el.scrollTop=0);await shot('final');
  }catch(error){result.status='FAIL';result.error=String(error);await shot('failure').catch(()=>{});console.error(label,error);}
  finally{results.push(result);console.log(JSON.stringify(result));await context.close();}
 }
}finally{await browser.close();await writeFile('artifacts/warm-stage2/result.json',JSON.stringify(results,null,2));}
assert.ok(results.every(x=>x.status==='PASS'),'Stage2 browser failure');
