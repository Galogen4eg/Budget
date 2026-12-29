import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
const url=process.env.WARM_CANDIDATE_URL||'http://127.0.0.1:4296';
assert.ok(['127.0.0.1','localhost'].includes(new URL(url).hostname),'Local synthetic fixture only');
const browser=await chromium.launch({...(process.env.WARM_CHROMIUM?{executablePath:process.env.WARM_CHROMIUM}:{}),headless:true,args:['--no-sandbox','--disable-gpu','--no-zygote']});
await mkdir('artifacts/warm-stage3',{recursive:true});
const results=[];
const matrix=[
 ...[320,390,1366,1920].flatMap(width=>['light','dark'].map(theme=>({width,theme,year:2026,month:0,days:31,profile:'populated'}))),
 {width:390,theme:'light',year:2025,month:1,days:28,profile:'populated'},
 {width:390,theme:'dark',year:2024,month:1,days:29,profile:'populated'},
 {width:1366,theme:'light',year:2026,month:3,days:30,profile:'populated'},
 ...['empty','beacon-only','negative-only','kopeck'].map(profile=>({width:390,theme:'light',year:2026,month:0,days:31,profile}))
];
const visible=l=>l.filter({visible:true}).first();
const readCents=text=>Math.round(Number(text.replace(/[\s\u00a0\u202f₽]/gu,'').replace(',','.').replace('−','-'))*100);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function touch(page,points){
 const client=await page.context().newCDPSession(page);
 try{
  await client.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await client.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
  for(const p of points.slice(1)){await client.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[p]});await sleep(30);}
  await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 }finally{await client.send('Emulation.setTouchEmulationEnabled',{enabled:false});await client.detach();}
}
try{
 for(const data of matrix){
  const {width,theme,year,month,days,profile}=data,label=[width,theme,year,month+1,profile].join('-');
  if(process.env.WARM_TEST_CASE&&process.env.WARM_TEST_CASE!==label)continue;
  const height=width===320?700:width===390?844:width===1366?768:1080;
  const context=await browser.newContext({viewport:{width,height},colorScheme:theme,timezoneId:'UTC',serviceWorkers:'block',hasTouch:width<768,reducedMotion:'no-preference'});
  const page=await context.newPage(),result={...data,status:'PENDING'},errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',route=>{const req=route.request(),o=new URL(req.url()).origin;return o===url||(req.method()==='GET'&&['https://fonts.googleapis.com','https://fonts.gstatic.com'].includes(o))?route.continue():route.abort();});
  await page.addInitScript(({theme,year,month,days,profile})=>{
   const fixed=new Date(year,month,15,12).getTime(),OriginalDate=Date;
   window.Date=new Proxy(OriginalDate,{construct(target,args){return Reflect.construct(target,args.length?args:[fixed]);},apply(target){return new target(fixed).toString();},get(target,key){return key==='now'?()=>fixed:Reflect.get(target,key);}});
   const d=day=>new Date(year,month,day,12).toISOString();
   const row=(id,amount,day,type='expense',scope)=>({id:'wave-'+id,amount,day,type,category:type==='income'?'salary':'food',memberId:'m1',date:d(day),note:'QA '+id,...(scope?{savingsAccountScope:scope}:{})});
   const populated=[row('small1',10.11,2),row('small2',.20,2),row('transfer',5.01,2,'expense','shared'),row('large',100.25,3),row('correction',-1.23,4),row('future',5.02,days)];
   const rows=profile==='populated'?populated:profile==='negative-only'?[row('correction',-1.23,4)]:profile==='kopeck'?[row('kopeck',.01,2)]:[row('income',10,1,'income')];
   const bills=profile==='populated'||profile==='beacon-only'?[{id:'p1',name:'QA Квартплата',amount:40.01,day:31,remind:false},{id:'p2',name:'QA Интернет',amount:20.02,day:31,remind:false},{id:'paid',name:'QA Оплачен',amount:70,day:31,remind:false}]:[{id:'paid',name:'QA Оплачен',amount:1,day:1,remind:false}];
   const monthKey=year+'-'+String(month+1).padStart(2,'0');
   localStorage.setItem('local_transactions',JSON.stringify(rows));localStorage.setItem('local_settings',JSON.stringify({defaultBudgetMode:'family',privacyMode:false,theme,initialBalance:170,targetMonthlyBudget:200,enableSmartReserve:false,manualReservedAmount:0,savingsRate:0,salaryDates:[16],mandatoryExpenses:bills,manualPaidExpenses:{[monthKey]:['paid']}}));localStorage.setItem('theme',theme);
   const original=window.matchMedia.bind(window);window.matchMedia=query=>{const result=original(query);return query==='(display-mode: standalone)'?new Proxy(result,{get(target,key){const value=key==='matches'?true:Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;}}):result;};
  },data);
  const shot=async(name)=>page.screenshot({path:'artifacts/warm-stage3/'+label+'-'+name+'.png',animations:'allow'});
  try{
   await page.goto(url,{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:/Локальный демо-режим/}).click();
   const root=page.getByTestId('overview-scroll-container');await root.waitFor({state:'visible'});
   const chart=visible(root.locator('[data-testid^="overview-chart-"]')),plot=chart.getByTestId('overview-chart-plot');
   await plot.waitFor({state:'visible'});await page.evaluate(()=>document.fonts.ready);
   await root.evaluate(el=>el.scrollTop=0);await shot('initial');
   const wave=plot.locator('[data-warm-wave]');
   if(profile==='empty'){
    assert.equal(await wave.count(),0);assert.match(await plot.innerText(),/расходов нет/i);assert.ok((await plot.boundingBox()).height<=44);
    assert.equal(await chart.getByRole('button',{name:'Таблица',exact:true}).isEnabled(),false);result.empty=true;result.status='PASS';continue;
   }
   await wave.waitFor({state:'visible'});const selector=wave.getByRole('slider',{name:'Выбрать день на графике расходов'}),columns=wave.locator('[data-warm-wave-day]'),beacon=wave.locator('[data-warm-wave-beacon]');
   assert.equal(await columns.count(),days);assert.equal(Number(await selector.getAttribute('aria-valuemax')),days);
   const actuals=await columns.evaluateAll(nodes=>nodes.map(el=>({day:Number(el.getAttribute('data-warm-wave-day')),amount:Number(el.getAttribute('data-wave-amount')),state:el.getAttribute('data-wave-state')})));
   result.actuals=actuals;
   const box=await selector.boundingBox();assert.ok(box.width>=44&&box.height>=44);
   const heightBefore=(await plot.boundingBox()).height;
   const geometry=await root.evaluate(el=>{const plot=[...el.querySelectorAll('[data-testid="overview-chart-plot"]')].find(e=>e.getBoundingClientRect().width>0),p=plot.getBoundingClientRect();const columns=[...plot.querySelectorAll('[data-warm-wave-day]')].map(e=>e.getBoundingClientRect());return {rootOverflow:el.scrollWidth-el.clientWidth,plotOverflow:plot.scrollWidth-plot.clientWidth,allInside:columns.every(b=>b.left>=p.left-1&&b.right<=p.right+1&&b.top>=p.top-1&&b.bottom<=p.bottom+1)}});
   assert.ok(geometry.rootOverflow<=2&&geometry.plotOverflow<=2&&geometry.allInside,JSON.stringify(geometry));result.geometry=geometry;
   if(profile==='negative-only'){assert.equal(actuals[3].amount,1.23);assert.equal(actuals[3].state,'normal');assert.equal(await beacon.count(),0);result.status='PASS';continue;}
   if(profile==='kopeck'){assert.equal(actuals[1].amount,.01);await selector.focus();await selector.press('Home');await selector.press('ArrowRight');assert.match(await selector.getAttribute('aria-valuetext'),/0,01 ₽/u);result.status='PASS';continue;}
   assert.equal(await beacon.count(),1);assert.equal(await chart.getByTestId('warm-wave-due-legend').count(),1);assert.equal(await beacon.getAttribute('data-warm-wave-beacon'),'2');
   if(profile==='beacon-only'){
    assert.ok(actuals.every(x=>x.amount===0));assert.match(await chart.innerText(),/Расходов пока нет/);result.status='PASS';continue;
   }
   assert.deepEqual(actuals.filter(x=>x.amount!==0).map(x=>[x.day,x.amount,x.state]),[[2,10.31,'normal'],[3,100.25,'over'],[4,1.23,'normal'],[days,5.02,'future-recorded']]);
   assert.equal(actuals[0].state,'zero');assert.equal(actuals[days-2].state,'future');assert.equal(actuals.reduce((sum,x)=>sum+Math.round(x.amount*100),0),11681);
   assert.match(await chart.getByTestId('overview-chart-total').textContent(),/116,81 ₽/u);
   const guide=wave.locator('[data-warm-wave-guide]');await guide.waitFor({state:'visible'});const baseGuide=await guide.evaluate(e=>e.style.bottom);
   const guideValue=await chart.getByTestId('overview-chart-guide').innerText();assert.match(guideValue,/48,18 ₽/u);result.guide={baseGuide,guideValue};
   await selector.scrollIntoViewIfNeeded();
   const day2=columns.nth(1),day3=columns.nth(2);
   const move=async(column)=>{const r=await column.boundingBox();await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await sleep(160);};
   await move(day2);await page.waitForFunction(()=>[...document.querySelectorAll('[data-warm-wave-day="2"]')].some(e=>e.getClientRects().length&&e.getAttribute('data-wave-selected')==='true'));
   const computed=column=>column.locator('.warm-wave-ink').evaluate(e=>{const t=new DOMMatrixReadOnly(getComputedStyle(e).transform);const r=e.getBoundingClientRect(),p=e.closest('[data-testid="overview-chart-plot"]').getBoundingClientRect();return {x:t.a,y:t.d,lift:t.m42,top:r.top,plotTop:p.top,right:r.right,plotRight:p.right,left:r.left,plotLeft:p.left};});
   const near=await computed(day2),far=await computed(columns.nth(days-1));
   assert.ok(near.lift<-5&&near.y>1.08&&Math.abs(far.lift)<1&&Math.abs(far.y-1)<.01,JSON.stringify({near,far}));
   await move(day3);const peak=await computed(day3);assert.ok(peak.top>=peak.plotTop-1&&peak.right<=peak.plotRight+1&&peak.left>=peak.plotLeft-1,JSON.stringify(peak));
   assert.equal(await guide.evaluate(e=>e.style.bottom),baseGuide);
   assert.match(await selector.getAttribute('aria-valuetext'),/100,25 ₽.*выше ориентира/u);
   result.magnet={near,far,peak};await shot('over-peak-hover');
   // Pin and repeat click on the real day column; then use preserved modal action.
   const hit=async(column)=>{const r=await column.boundingBox();await page.mouse.click(r.x+r.width/2,r.y+r.height/2);};
   await hit(day2);assert.equal(await day2.getAttribute('data-wave-pinned'),'true');
   await move(day3);assert.equal(await day2.getAttribute('data-wave-pinned'),'true');
   await hit(day2);assert.equal(await day2.getAttribute('data-wave-pinned'),'false');
   await hit(day2);await wave.getByTestId('warm-wave-details').click();
   const dayDialog=page.getByTestId('terra-day-detail');await dayDialog.waitFor({state:'visible'});
   assert.match(await dayDialog.getByTestId('day-detail-expense').textContent(),/10,31 ₽/u);
   await dayDialog.getByRole('button',{name:'Закрыть детали дня'}).click();await dayDialog.waitFor({state:'hidden'});
   // Keyboard target, exact date values and tooltip clamping at both edges.
   await page.mouse.move(0,0);await selector.focus();await selector.press('Home');
   assert.equal(await selector.getAttribute('aria-valuenow'),'1');assert.match(await selector.getAttribute('aria-valuetext'),/Расходов нет/u);
   const tip=wave.getByTestId('overview-chart-readout');await tip.waitFor({state:'visible'});
   const checkTip=async()=>{const t=await tip.boundingBox(),p=await plot.boundingBox();assert.ok(t.x>=p.x-1&&t.x+t.width<=p.x+p.width+1&&t.y>=p.y-1&&t.y+t.height<=p.y+p.height+1,JSON.stringify({t,p}));assert.equal(await tip.evaluate(e=>getComputedStyle(e).pointerEvents),'none');};
   await checkTip();await selector.press('End');await checkTip();assert.equal(Number(await selector.getAttribute('aria-valuenow')),days);
   assert.match(await selector.getAttribute('aria-valuetext'),/Будущая запись: 5,02 ₽.*60,03 ₽/u);
   await shot('future-payment');
   await selector.press('Enter');assert.equal(await columns.nth(days-1).getAttribute('data-wave-pinned'),'true');
   const savedManual=await page.evaluate(()=>JSON.parse(localStorage.getItem('local_settings')).manualPaidExpenses);
   await wave.getByTestId('warm-wave-dues-action').click();
   const reserve=page.getByTestId('terra-reserve-dialog');await reserve.waitFor({state:'visible'});
   await reserve.getByText('QA Квартплата',{exact:true}).waitFor({state:'visible'});await reserve.getByText('QA Интернет',{exact:true}).waitFor({state:'visible'});
   await reserve.getByRole('button',{name:'Закрыть',exact:true}).click();await reserve.waitFor({state:'hidden'});
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('local_settings')).manualPaidExpenses),savedManual,'Beacon action must never mark or pay automatically');
   await selector.focus();await selector.press('Escape');assert.equal(await wave.locator('[data-wave-pinned="true"]').count(),0);
   await tip.waitFor({state:'hidden'});await selector.press('Home');await selector.press('ArrowRight');assert.equal(await selector.getAttribute('aria-valuenow'),'2');
   await selector.press('Escape');await page.mouse.move(0,0);
   await page.emulateMedia({reducedMotion:'reduce'});await move(day2);
   const reduced=await computed(day2);assert.ok(Math.abs(reduced.lift)<.01&&Math.abs(reduced.y-1)<.01);
   assert.equal(await beacon.evaluate(e=>getComputedStyle(e,'::after').animationName),'none');
   await page.emulateMedia({reducedMotion:'no-preference'});
   // Actual native vertical touch scroll remains available; horizontal scrub releases decoration.
   if(width===390&&theme==='light'){
    await selector.scrollIntoViewIfNeeded();const r=await selector.boundingBox(),beforeScroll=await root.evaluate(e=>e.scrollTop);
    await touch(page,[{x:r.x+r.width*.5,y:r.y+110},{x:r.x+r.width*.5,y:r.y+80},{x:r.x+r.width*.5,y:r.y+40},{x:r.x+r.width*.5,y:r.y+5}]);await sleep(200);
    const afterScroll=await root.evaluate(e=>e.scrollTop);assert.ok(afterScroll>beforeScroll+10,JSON.stringify({beforeScroll,afterScroll}));result.nativeScroll={beforeScroll,afterScroll};
    await selector.scrollIntoViewIfNeeded();const q=await selector.boundingBox();
    await touch(page,[{x:q.x+10,y:q.y+70},{x:q.x+q.width*.4,y:q.y+70},{x:q.x+q.width*.8,y:q.y+70}]);await sleep(500);
    assert.equal(await wave.locator('.warm-wave-band').getAttribute('data-magnet-live'),'false');
   }
   // Day table is elapsed only. Week/year remain the original visual and same plot height.
   await chart.getByRole('button',{name:'Таблица',exact:true}).click();const table=chart.getByTestId('overview-chart-values');await table.waitFor({state:'visible'});
   const tableTexts=await table.getByRole('button').locator(':scope > span:last-child').allTextContents();
   assert.equal(tableTexts.length,15);assert.equal(tableTexts.reduce((total,t)=>total+readCents(t),0),11179);
   assert.match(await chart.getByTestId('overview-chart-total').textContent(),/111,79 ₽/u);
   await chart.getByRole('button',{name:'График',exact:true}).click();await wave.waitFor({state:'visible'});
   const periods=chart.getByRole('group',{name:'Период динамики расходов'});
   await periods.getByRole('button',{name:'Неделя',exact:true}).click();assert.equal(await wave.count(),0);assert.ok(Math.abs((await plot.boundingBox()).height-heightBefore)<=1);
   await chart.getByRole('button',{name:'Предыдущая неделя',exact:true}).click();assert.ok(Math.abs((await plot.boundingBox()).height-heightBefore)<=1);
   await periods.getByRole('button',{name:'Месяц',exact:true}).click();await plot.locator('.recharts-bar-rectangle').first().waitFor({state:'visible'});assert.ok(Math.abs((await plot.boundingBox()).height-heightBefore)<=1);
   await periods.getByRole('button',{name:'День',exact:true}).click();await wave.waitFor({state:'visible'});
   // A recurring monthly plan preview must not redraw daily guide.
   if(width===390&&theme==='light'){
    const toggle=visible(root.getByTestId('warm-limit-toggle'));await toggle.click();const editor=visible(root.getByTestId('warm-limit-panel'));await editor.getByTestId('warm-limit-exact').fill('350');
    assert.equal(await guide.evaluate(e=>e.style.bottom),baseGuide);
    await periods.getByRole('button',{name:'Месяц',exact:true}).click();assert.match(await chart.getByTestId('overview-chart-guide').innerText(),/Предпросмотр лимита: 350 ₽/u);
    await editor.getByRole('button',{name:'Отмена',exact:true}).click();await periods.getByRole('button',{name:'День',exact:true}).click();await wave.waitFor({state:'visible'});
   }
   await visible(root.getByRole('button',{name:'Скрыть суммы',exact:true})).click();
   await page.waitForFunction(()=>document.querySelector('[data-warm-private="true"]'));
   assert.equal(await root.locator('[data-warm-wave],[data-warm-wave-day],[data-warm-wave-beacon],[data-wave-amount],[data-testid="overview-chart-readout"],[data-warm-wave-guide],[data-testid="warm-wave-due-legend"]').count(),0);
   assert.equal(await root.locator('[data-terra-chart-visual="true"]').count(),0);await root.evaluate(el=>el.scrollTop=0);await shot('private');
   await visible(root.getByRole('button',{name:'Показать суммы',exact:true})).click();await wave.waitFor({state:'visible'});
   const personal=visible(root.getByRole('button',{name:'Личный',exact:true}));await personal.click();assert.equal(await root.locator('[data-warm-wave-beacon],[data-warm-wave-guide],[data-testid="warm-wave-due-legend"]').count(),0);
   await visible(root.getByRole('button',{name:'Семейный',exact:true})).click();await wave.waitFor({state:'visible'});
   assert.deepEqual(errors,[]);result.status='PASS';await root.evaluate(el=>el.scrollTop=0);await shot('final');
  }catch(error){result.status='FAIL';result.error=String(error);console.error(label,error);await shot('failure').catch(()=>{});}
  finally{results.push(result);console.log(JSON.stringify(result));await context.close();}
 }
}finally{await browser.close();await writeFile('artifacts/warm-stage3/result.json',JSON.stringify(results,null,2));}
assert.ok(results.every(x=>x.status==='PASS'),'Stage3 browser test failure');
